import type { PrismaClient } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import {
  defaultEmailService,
  type EmailProvider,
} from '../notifications/email.service.js';
import type {
  CompanyRoleType,
  EmailDeliveryResult,
  MembershipStatusType,
  PlatformRoleType,
} from '../../types/index.js';
import {
  generateSecureToken,
  generateUniqueSlugSuffix,
  hashPassword,
  hashToken,
  normalizeEmail,
  parseDurationToMs,
  pickAvatarColor,
  slugifyCompanyName,
  verifyPassword,
} from '../../utils/crypto.js';
import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  gone,
  unauthorized,
} from '../../utils/errors.js';
import { signAccessToken } from '../../utils/jwt.js';
import type {
  LoginInput,
  RegisterCompanyInput,
  ResendVerificationInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from './auth.schemas.js';

export interface SafeUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  platformRole: PlatformRoleType;
  status: string;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserMembershipSummary {
  membershipId: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  companyDomain: string | null;
  companyTimezone: string;
  companyStatus: string;
  role: CompanyRoleType;
  status: MembershipStatusType;
  joinedAt: string | null;
}

export interface SessionResult {
  accessToken: string;
  expiresIn: string;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  user: SafeUser;
  memberships: UserMembershipSummary[];
  activeCompanyId: string | null;
}

export interface RegisterCompanyResult {
  company: {
    id: string;
    name: string;
    slug: string;
    domain: string | null;
    timezone: string;
    status: string;
  };
  user: SafeUser;
  emailDelivery: EmailDeliveryResult;
  verificationRequired: true;
}

function serializeUser(user: {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  platformRole: PlatformRoleType;
  status: string;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}): SafeUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    avatarColor: user.avatarColor,
    platformRole: user.platformRole,
    status: user.status,
    emailVerifiedAt: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}

function serializeMembership(m: {
  id: string;
  companyId: string;
  role: CompanyRoleType;
  status: MembershipStatusType;
  joinedAt: Date | null;
  company: {
    name: string;
    slug: string;
    domain: string | null;
    timezone: string;
    status: string;
  };
}): UserMembershipSummary {
  return {
    membershipId: m.id,
    companyId: m.companyId,
    companyName: m.company.name,
    companySlug: m.company.slug,
    companyDomain: m.company.domain,
    companyTimezone: m.company.timezone,
    companyStatus: m.company.status,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt ? m.joinedAt.toISOString() : null,
  };
}

export class AuthService {
  constructor(
    private readonly db: PrismaClient = defaultPrisma,
    private readonly emailService: EmailProvider = defaultEmailService,
  ) {}

  private async generateUniqueCompanySlug(name: string): Promise<string> {
    const base = slugifyCompanyName(name);
    const existing = await this.db.company.findUnique({
      where: { slug: base },
      select: { id: true },
    });
    if (!existing) return base;
    return `${base}-${generateUniqueSlugSuffix()}`;
  }

  private async issueSession(
    user: {
      id: string;
      email: string;
      displayName: string;
      avatarUrl: string | null;
      avatarColor: string;
      platformRole: PlatformRoleType;
      status: string;
      emailVerifiedAt: Date | null;
      lastLoginAt: Date | null;
      createdAt: Date;
    },
    meta: { userAgent?: string; ipAddress?: string; requestedCompanyId?: string },
  ): Promise<SessionResult> {
    const membershipsRaw = await this.db.membership.findMany({
      where: { userId: user.id, status: { not: 'REMOVED' } },
      orderBy: [{ joinedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        company: {
          select: {
            name: true,
            slug: true,
            domain: true,
            timezone: true,
            status: true,
          },
        },
      },
    });

    const memberships = membershipsRaw.map(serializeMembership);
    const activeMemberships = memberships.filter(
      (m) => m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE',
    );

    let activeCompanyId: string | null = null;
    if (meta.requestedCompanyId) {
      const match = activeMemberships.find((m) => m.companyId === meta.requestedCompanyId);
      if (!match) {
        throw forbidden('You do not have an active membership in the requested company');
      }
      activeCompanyId = match.companyId;
    } else {
      activeCompanyId = activeMemberships[0]?.companyId ?? null;
    }

    const rawRefreshToken = generateSecureToken(48);
    const refreshTokenHash = hashToken(rawRefreshToken);
    const refreshTokenExpiresAt = new Date(
      Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
    );

    await this.db.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshTokenHash,
        expiresAt: refreshTokenExpiresAt,
        ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 500) } : {}),
        ...(meta.ipAddress ? { ipAddress: meta.ipAddress.slice(0, 64) } : {}),
      },
    });

    const accessToken = signAccessToken({
      userId: user.id,
      email: user.email,
      platformRole: user.platformRole,
      ...(activeCompanyId ? { activeCompanyId } : {}),
    });

    return {
      accessToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshToken: rawRefreshToken,
      refreshTokenExpiresAt,
      user: serializeUser(user),
      memberships,
      activeCompanyId,
    };
  }

  async registerCompany(input: RegisterCompanyInput): Promise<RegisterCompanyResult> {
    const email = normalizeEmail(input.email);

    const existingUser = await this.db.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw conflict(
        'An account with this email address already exists',
        undefined,
        'EMAIL_ALREADY_EXISTS',
      );
    }

    const passwordHash = await hashPassword(input.password);
    const slug = await this.generateUniqueCompanySlug(input.companyName);
    const rawVerificationToken = generateSecureToken(32);
    const verificationTokenHash = hashToken(rawVerificationToken);
    const expiresAt = new Date(
      Date.now() + env.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000,
    );

    const created = await this.db.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          name: input.companyName,
          slug,
          domain: input.companyDomain ?? null,
          timezone: input.timezone,
          status: 'PENDING_VERIFICATION',
        },
      });

      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          displayName: input.adminName,
          avatarColor: pickAvatarColor(email),
          platformRole: 'USER',
          status: 'PENDING',
        },
      });

      await tx.membership.create({
        data: {
          companyId: company.id,
          userId: user.id,
          role: 'COMPANY_ADMIN',
          status: 'PENDING_VERIFICATION',
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          companyId: company.id,
          email,
          purpose: 'COMPANY_REGISTRATION',
          tokenHash: verificationTokenHash,
          expiresAt,
        },
      });

      return { company, user };
    });

    const verificationUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawVerificationToken)}`;

    const emailDelivery = await this.emailService.sendVerificationEmail({
      to: email,
      recipientName: input.adminName,
      companyName: input.companyName,
      verificationUrl,
      purpose: 'COMPANY_REGISTRATION',
      expiresHours: env.VERIFICATION_TOKEN_EXPIRES_HOURS,
    });

    return {
      company: {
        id: created.company.id,
        name: created.company.name,
        slug: created.company.slug,
        domain: created.company.domain,
        timezone: created.company.timezone,
        status: created.company.status,
      },
      user: serializeUser(created.user),
      emailDelivery,
      verificationRequired: true,
    };
  }

  async verifyEmail(input: VerifyEmailInput): Promise<{
    verified: true;
    purpose: string;
    email: string;
    companyName: string | null;
  }> {
    const tokenHash = hashToken(input.token);

    const record = await this.db.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: {
        user: { select: { id: true, email: true, status: true, emailVerifiedAt: true } },
        company: { select: { id: true, name: true, status: true } },
      },
    });

    if (!record) {
      throw badRequest('Invalid verification token', undefined, 'INVALID_VERIFICATION_TOKEN');
    }

    if (record.usedAt) {
      throw conflict(
        'This verification link has already been used',
        undefined,
        'TOKEN_ALREADY_USED',
      );
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      throw gone('This verification link has expired. Please request a new one.', 'TOKEN_EXPIRED');
    }

    const now = new Date();

    await this.db.$transaction(async (tx) => {
      // Atomic single-use claim prevents concurrent double-verification races.
      const claim = await tx.emailVerificationToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (claim.count !== 1) {
        throw conflict(
          'This verification link has already been used',
          undefined,
          'TOKEN_ALREADY_USED',
        );
      }

      await tx.user.update({
        where: { id: record.userId },
        data: {
          emailVerifiedAt: record.user.emailVerifiedAt ?? now,
          status: record.user.status === 'DISABLED' ? 'DISABLED' : 'ACTIVE',
        },
      });

      if (record.companyId) {
        if (record.purpose === 'COMPANY_REGISTRATION') {
          await tx.company.update({
            where: { id: record.companyId },
            data: {
              status: record.company?.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
              emailVerifiedAt: now,
            },
          });
        }

        await tx.membership.updateMany({
          where: {
            companyId: record.companyId,
            userId: record.userId,
            status: 'PENDING_VERIFICATION',
          },
          data: {
            status: 'ACTIVE',
            joinedAt: now,
          },
        });
      }
    });

    return {
      verified: true,
      purpose: record.purpose,
      email: record.email,
      companyName: record.company?.name ?? null,
    };
  }

  async resendVerification(input: ResendVerificationInput): Promise<{
    sent: true;
    message: string;
    emailDelivery?: EmailDeliveryResult;
  }> {
    const email = normalizeEmail(input.email);
    const genericMessage =
      'If an unverified account matches that email, a new verification email has been requested.';

    const user = await this.db.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { status: 'PENDING_VERIFICATION' },
          include: { company: { select: { id: true, name: true } } },
          take: 1,
        },
      },
    });

    if (!user || user.status !== 'PENDING') {
      return { sent: true, message: genericMessage };
    }

    const membership = user.memberships[0];
    const purpose =
      membership?.role === 'COMPANY_ADMIN' ? 'COMPANY_REGISTRATION' : 'EMPLOYEE_INVITATION';
    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(
      Date.now() + env.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000,
    );

    await this.db.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: new Date() },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          companyId: membership?.companyId ?? null,
          email,
          purpose,
          tokenHash,
          expiresAt,
        },
      });
    });

    const verificationUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawToken)}`;

    const emailDelivery = await this.emailService.sendVerificationEmail({
      to: email,
      recipientName: user.displayName,
      companyName: membership?.company.name ?? 'Doodle Clash',
      verificationUrl,
      purpose,
      expiresHours: env.VERIFICATION_TOKEN_EXPIRES_HOURS,
    });

    return { sent: true, message: genericMessage, emailDelivery };
  }

  async login(
    input: LoginInput,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<SessionResult> {
    const email = normalizeEmail(input.email);

    const user = await this.db.user.findUnique({ where: { email } });
    if (!user) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const validPassword = await verifyPassword(user.passwordHash, input.password);
    if (!validPassword) {
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    if (user.status === 'DISABLED') {
      throw forbidden('Your account has been disabled', 'ACCOUNT_DISABLED');
    }

    if (user.status === 'PENDING' || !user.emailVerifiedAt) {
      throw forbidden(
        'Please verify your email address before signing in',
        'EMAIL_NOT_VERIFIED',
      );
    }

    const updatedUser = await this.db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueSession(updatedUser, {
      ...meta,
      ...(input.companyId ? { requestedCompanyId: input.companyId } : {}),
    });
  }

  async refresh(
    rawRefreshToken: string | undefined,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<SessionResult> {
    if (!rawRefreshToken) {
      throw unauthorized('Refresh token is missing', 'REFRESH_TOKEN_MISSING');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const stored = await this.db.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored) {
      throw unauthorized('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    // Reuse detection: if an already-revoked refresh token is presented, revoke all user sessions.
    if (stored.revokedAt) {
      await this.db.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw unauthorized(
        'Refresh token reuse detected. Please sign in again.',
        'REFRESH_TOKEN_REUSED',
      );
    }

    if (stored.expiresAt.getTime() <= Date.now()) {
      await this.db.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });
      throw unauthorized('Refresh token has expired. Please sign in again.', 'REFRESH_TOKEN_EXPIRED');
    }

    if (stored.user.status === 'DISABLED') {
      throw forbidden('Your account has been disabled', 'ACCOUNT_DISABLED');
    }

    if (stored.user.status === 'PENDING') {
      throw forbidden('Please verify your email address first', 'EMAIL_NOT_VERIFIED');
    }

    const newRawRefreshToken = generateSecureToken(48);
    const newRefreshTokenHash = hashToken(newRawRefreshToken);
    const newExpiresAt = new Date(
      Date.now() + parseDurationToMs(env.JWT_REFRESH_EXPIRES_IN),
    );

    await this.db.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({
        data: {
          userId: stored.userId,
          tokenHash: newRefreshTokenHash,
          expiresAt: newExpiresAt,
          ...(meta.userAgent ? { userAgent: meta.userAgent.slice(0, 500) } : {}),
          ...(meta.ipAddress ? { ipAddress: meta.ipAddress.slice(0, 64) } : {}),
        },
      });

      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedByTokenId: created.id },
      });

      if (revoked.count !== 1) {
        throw new AppError(
          401,
          'REFRESH_TOKEN_REUSED',
          'Refresh token has already been rotated. Please sign in again.',
        );
      }
    });

    const membershipsRaw = await this.db.membership.findMany({
      where: { userId: stored.userId, status: { not: 'REMOVED' } },
      orderBy: [{ joinedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        company: {
          select: {
            name: true,
            slug: true,
            domain: true,
            timezone: true,
            status: true,
          },
        },
      },
    });

    const memberships = membershipsRaw.map(serializeMembership);
    const activeCompanyId =
      memberships.find((m) => m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE')?.companyId ??
      null;

    const accessToken = signAccessToken({
      userId: stored.user.id,
      email: stored.user.email,
      platformRole: stored.user.platformRole,
      ...(activeCompanyId ? { activeCompanyId } : {}),
    });

    return {
      accessToken,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshToken: newRawRefreshToken,
      refreshTokenExpiresAt: newExpiresAt,
      user: serializeUser(stored.user),
      memberships,
      activeCompanyId,
    };
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = hashToken(rawRefreshToken);
    await this.db.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async getMe(
    userId: string,
    requestedCompanyId?: string,
  ): Promise<{
    user: SafeUser;
    memberships: UserMembershipSummary[];
    activeCompanyId: string | null;
  }> {
    const user = await this.db.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw unauthorized('User not found', 'USER_NOT_FOUND');
    }

    const membershipsRaw = await this.db.membership.findMany({
      where: { userId: user.id, status: { not: 'REMOVED' } },
      orderBy: [{ joinedAt: 'asc' }, { createdAt: 'asc' }],
      include: {
        company: {
          select: {
            name: true,
            slug: true,
            domain: true,
            timezone: true,
            status: true,
          },
        },
      },
    });

    const memberships = membershipsRaw.map(serializeMembership);
    const activeMemberships = memberships.filter(
      (m) => m.status === 'ACTIVE' && m.companyStatus === 'ACTIVE',
    );
    const activeCompanyId =
      requestedCompanyId && activeMemberships.some((m) => m.companyId === requestedCompanyId)
        ? requestedCompanyId
        : (activeMemberships[0]?.companyId ?? null);

    return {
      user: serializeUser(user),
      memberships,
      activeCompanyId,
    };
  }

  async updateMe(userId: string, input: UpdateProfileInput): Promise<SafeUser> {
    const updated = await this.db.user.update({
      where: { id: userId },
      data: {
        ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
        ...(input.avatarColor !== undefined ? { avatarColor: input.avatarColor } : {}),
      },
    });
    return serializeUser(updated);
  }
}

export const authService = new AuthService();
