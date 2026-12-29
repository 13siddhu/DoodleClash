import type { PrismaClient } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import type { CompanyRoleType, EmailDeliveryResult } from '../../types/index.js';
import {
  generateSecureToken,
  hashPassword,
  hashToken,
  normalizeEmail,
  pickAvatarColor,
  verifyPassword,
} from '../../utils/crypto.js';
import {
  badRequest,
  conflict,
  forbidden,
  gone,
  notFound,
  unauthorized,
} from '../../utils/errors.js';
import {
  defaultEmailService,
  type EmailProvider,
} from '../notifications/email.service.js';
import type {
  AcceptInvitationInput,
  BulkInvitationInput,
  CreateInvitationInput,
  ListInvitationsQuery,
} from './invitations.schemas.js';

export interface InvitationDTO {
  id: string;
  email: string;
  role: CompanyRoleType;
  status: string;
  effectiveStatus: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedBy: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface CreateInvitationResult {
  invitation: InvitationDTO;
  emailDelivery: EmailDeliveryResult;
}

export interface BulkInvitationResult {
  invited: Array<{ email: string; invitationId: string; emailDelivery: EmailDeliveryResult }>;
  skipped: Array<{ email: string; reason: string }>;
  failed: Array<{ email: string; reason: string }>;
}

export interface VerifyInvitationResult {
  companyName: string;
  companySlug: string;
  email: string;
  role: CompanyRoleType;
  expiresAt: string;
  existingUser: boolean;
}

export interface AcceptInvitationResult {
  accepted: true;
  companyName: string;
  role: CompanyRoleType;
  membershipStatus: 'ACTIVE' | 'PENDING_VERIFICATION';
  verificationRequired: boolean;
  emailDelivery?: EmailDeliveryResult;
}

function serializeInvitation(inv: {
  id: string;
  email: string;
  role: CompanyRoleType;
  status: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  createdAt: Date;
  invitedBy: {
    id: string;
    displayName: string;
    email: string;
  };
}): InvitationDTO {
  const isExpired = inv.status === 'PENDING' && inv.expiresAt.getTime() <= Date.now();
  return {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    status: inv.status,
    effectiveStatus: isExpired ? 'EXPIRED' : inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    acceptedAt: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
    createdAt: inv.createdAt.toISOString(),
    invitedBy: inv.invitedBy,
  };
}

export class InvitationsService {
  constructor(
    private readonly db: PrismaClient = defaultPrisma,
    private readonly emailService: EmailProvider = defaultEmailService,
  ) {}

  async createInvitation(
    companyId: string,
    actorUserId: string,
    input: CreateInvitationInput,
  ): Promise<CreateInvitationResult> {
    const email = normalizeEmail(input.email);

    const [company, inviter, existingUser] = await Promise.all([
      this.db.company.findUnique({ where: { id: companyId }, select: { id: true, name: true, status: true } }),
      this.db.user.findUnique({ where: { id: actorUserId }, select: { id: true, displayName: true } }),
      this.db.user.findUnique({
        where: { email },
        select: {
          id: true,
          memberships: {
            where: { companyId },
            select: { id: true, status: true },
          },
        },
      }),
    ]);

    if (!company || company.status !== 'ACTIVE') {
      throw forbidden('Company workspace is not active');
    }
    if (!inviter) {
      throw unauthorized('Inviting user not found');
    }

    const existingMembership = existingUser?.memberships[0];
    if (existingMembership && existingMembership.status === 'ACTIVE') {
      throw conflict(
        'This employee is already an active member of your workspace',
        undefined,
        'MEMBER_ALREADY_EXISTS',
      );
    }

    const now = new Date();
    const pendingInvite = await this.db.invitation.findFirst({
      where: {
        companyId,
        email,
        status: 'PENDING',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (pendingInvite) {
      if (pendingInvite.expiresAt.getTime() > now.getTime()) {
        throw conflict(
          'A valid pending invitation already exists for this email. You can resend or revoke it.',
          undefined,
          'INVITATION_ALREADY_PENDING',
        );
      }
      await this.db.invitation.update({
        where: { id: pendingInvite.id },
        data: { status: 'EXPIRED' },
      });
    }

    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(now.getTime() + env.INVITATION_EXPIRES_HOURS * 60 * 60 * 1000);

    const invitation = await this.db.invitation.create({
      data: {
        companyId,
        email,
        role: input.role,
        tokenHash,
        invitedById: actorUserId,
        status: 'PENDING',
        expiresAt,
      },
      include: {
        invitedBy: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });

    const acceptUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/invitations/accept?token=${encodeURIComponent(rawToken)}`;

    const emailDelivery = await this.emailService.sendInvitationEmail({
      to: email,
      companyName: company.name,
      inviterName: inviter.displayName,
      role: input.role,
      acceptUrl,
      expiresHours: env.INVITATION_EXPIRES_HOURS,
    });

    return {
      invitation: serializeInvitation(invitation),
      emailDelivery,
    };
  }

  async createBulkInvitations(
    companyId: string,
    actorUserId: string,
    input: BulkInvitationInput,
  ): Promise<BulkInvitationResult> {
    const uniqueEmails = Array.from(new Set(input.emails.map(normalizeEmail)));

    const result: BulkInvitationResult = {
      invited: [],
      skipped: [],
      failed: [],
    };

    for (const email of uniqueEmails) {
      try {
        const created = await this.createInvitation(companyId, actorUserId, {
          email,
          role: input.role,
        });
        result.invited.push({
          email,
          invitationId: created.invitation.id,
          emailDelivery: created.emailDelivery,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          'code' in error &&
          (error.code === 'MEMBER_ALREADY_EXISTS' || error.code === 'INVITATION_ALREADY_PENDING')
        ) {
          result.skipped.push({ email, reason: error.message });
        } else {
          result.failed.push({
            email,
            reason: error instanceof Error ? error.message : 'Failed to create invitation',
          });
        }
      }
    }

    return result;
  }

  async listInvitations(
    companyId: string,
    query: ListInvitationsQuery,
  ): Promise<InvitationDTO[]> {
    const now = new Date();
    const invitations = await this.db.invitation.findMany({
      where: {
        companyId,
        ...(query.status && query.status !== 'EXPIRED' ? { status: query.status } : {}),
        ...(query.status === 'EXPIRED'
          ? {
              OR: [
                { status: 'EXPIRED' },
                { status: 'PENDING', expiresAt: { lte: now } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        invitedBy: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });

    const serialized = invitations.map(serializeInvitation);
    if (query.status === 'PENDING') {
      return serialized.filter((item) => item.effectiveStatus === 'PENDING');
    }
    return serialized;
  }

  async resendInvitation(
    companyId: string,
    actorUserId: string,
    invitationId: string,
  ): Promise<CreateInvitationResult> {
    const existing = await this.db.invitation.findFirst({
      where: { id: invitationId, companyId },
      include: {
        company: { select: { name: true, status: true } },
      },
    });

    if (!existing) {
      throw notFound('Invitation not found in this workspace');
    }

    if (existing.company.status !== 'ACTIVE') {
      throw forbidden('Company workspace is not active');
    }

    if (existing.status === 'ACCEPTED') {
      throw conflict('Accepted invitations cannot be resent', undefined, 'INVITATION_ACCEPTED');
    }

    if (existing.status === 'REVOKED') {
      throw conflict('Revoked invitations cannot be resent. Create a new invitation instead.', undefined, 'INVITATION_REVOKED');
    }

    const inviter = await this.db.user.findUnique({
      where: { id: actorUserId },
      select: { id: true, displayName: true },
    });
    if (!inviter) {
      throw unauthorized('Inviting user not found');
    }

    const rawToken = generateSecureToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + env.INVITATION_EXPIRES_HOURS * 60 * 60 * 1000);

    const updated = await this.db.invitation.update({
      where: { id: existing.id },
      data: {
        tokenHash,
        expiresAt,
        status: 'PENDING',
        invitedById: actorUserId,
      },
      include: {
        invitedBy: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });

    const acceptUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/invitations/accept?token=${encodeURIComponent(rawToken)}`;

    const emailDelivery = await this.emailService.sendInvitationEmail({
      to: updated.email,
      companyName: existing.company.name,
      inviterName: inviter.displayName,
      role: updated.role,
      acceptUrl,
      expiresHours: env.INVITATION_EXPIRES_HOURS,
    });

    return {
      invitation: serializeInvitation(updated),
      emailDelivery,
    };
  }

  async revokeInvitation(companyId: string, invitationId: string): Promise<InvitationDTO> {
    const existing = await this.db.invitation.findFirst({
      where: { id: invitationId, companyId },
    });

    if (!existing) {
      throw notFound('Invitation not found in this workspace');
    }

    if (existing.status === 'ACCEPTED') {
      throw conflict('Cannot revoke an invitation that has already been accepted');
    }

    const updated = await this.db.invitation.update({
      where: { id: existing.id },
      data: { status: 'REVOKED' },
      include: {
        invitedBy: {
          select: { id: true, displayName: true, email: true },
        },
      },
    });

    return serializeInvitation(updated);
  }

  async verifyInvitation(rawToken: string): Promise<VerifyInvitationResult> {
    const tokenHash = hashToken(rawToken);
    const invitation = await this.db.invitation.findUnique({
      where: { tokenHash },
      include: {
        company: { select: { name: true, slug: true, status: true } },
      },
    });

    if (!invitation) {
      throw notFound('Invitation link is invalid', 'INVALID_INVITATION');
    }

    if (invitation.status === 'REVOKED') {
      throw gone('This invitation has been revoked by your company admin', 'INVITATION_REVOKED');
    }

    if (invitation.status === 'ACCEPTED') {
      throw conflict('This invitation has already been accepted', undefined, 'INVITATION_ACCEPTED');
    }

    if (invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= Date.now()) {
      throw gone('This invitation link has expired. Ask your admin to resend it.', 'INVITATION_EXPIRED');
    }

    if (invitation.company.status !== 'ACTIVE') {
      throw forbidden('This company workspace is currently unavailable', 'COMPANY_INACTIVE');
    }

    const existingUser = await this.db.user.findUnique({
      where: { email: invitation.email },
      select: { id: true },
    });

    return {
      companyName: invitation.company.name,
      companySlug: invitation.company.slug,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt.toISOString(),
      existingUser: Boolean(existingUser),
    };
  }

  async acceptInvitation(
    input: AcceptInvitationInput,
    authenticatedUser?: { userId: string; email: string },
  ): Promise<AcceptInvitationResult> {
    const tokenHash = hashToken(input.token);
    const submittedEmail = normalizeEmail(input.email);

    const invitation = await this.db.invitation.findUnique({
      where: { tokenHash },
      include: {
        company: { select: { id: true, name: true, status: true } },
      },
    });

    if (!invitation) {
      throw notFound('Invitation link is invalid', 'INVALID_INVITATION');
    }

    if (invitation.status === 'REVOKED') {
      throw gone('This invitation has been revoked', 'INVITATION_REVOKED');
    }

    if (invitation.status === 'ACCEPTED') {
      throw conflict('This invitation has already been accepted', undefined, 'INVITATION_ACCEPTED');
    }

    if (invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= Date.now()) {
      throw gone('This invitation link has expired', 'INVITATION_EXPIRED');
    }

    if (invitation.company.status !== 'ACTIVE') {
      throw forbidden('This company workspace is currently unavailable', 'COMPANY_INACTIVE');
    }

    if (submittedEmail !== invitation.email) {
      throw forbidden(
        'The email address does not match the invited email for this link',
        'INVITATION_EMAIL_MISMATCH',
      );
    }

    const existingUser = await this.db.user.findUnique({
      where: { email: invitation.email },
      include: {
        memberships: {
          where: { companyId: invitation.companyId },
          select: { id: true, status: true },
        },
      },
    });

    const now = new Date();

    // Case 1: Existing account accepting invitation into another company
    if (existingUser) {
      if (existingUser.status === 'DISABLED') {
        throw forbidden('This account has been disabled', 'ACCOUNT_DISABLED');
      }

      const existingMembership = existingUser.memberships[0];
      if (existingMembership?.status === 'ACTIVE') {
        throw conflict(
          'You are already an active member of this company workspace',
          undefined,
          'MEMBER_ALREADY_EXISTS',
        );
      }

      const isAuthenticatedOwner =
        authenticatedUser && authenticatedUser.userId === existingUser.id;

      if (!isAuthenticatedOwner) {
        const candidatePassword = input.existingAccountPassword ?? input.password;
        if (!candidatePassword) {
          throw unauthorized(
            'Please enter your existing account password to accept this invitation',
            'PASSWORD_REQUIRED',
          );
        }
        const ok = await verifyPassword(existingUser.passwordHash, candidatePassword);
        if (!ok) {
          throw unauthorized('Incorrect password for existing account', 'INVALID_CREDENTIALS');
        }
      }

      const alreadyVerified = Boolean(existingUser.emailVerifiedAt) && existingUser.status === 'ACTIVE';
      const targetMembershipStatus: 'ACTIVE' | 'PENDING_VERIFICATION' = alreadyVerified
        ? 'ACTIVE'
        : 'PENDING_VERIFICATION';

      let rawVerificationToken: string | null = null;
      if (!alreadyVerified) {
        rawVerificationToken = generateSecureToken(32);
      }

      await this.db.$transaction(async (tx) => {
        const claim = await tx.invitation.updateMany({
          where: { id: invitation.id, status: 'PENDING' },
          data: {
            status: 'ACCEPTED',
            acceptedAt: now,
            acceptedByUserId: existingUser.id,
          },
        });
        if (claim.count !== 1) {
          throw conflict('This invitation has already been accepted', undefined, 'INVITATION_ACCEPTED');
        }

        if (existingMembership) {
          await tx.membership.update({
            where: { id: existingMembership.id },
            data: {
              role: invitation.role,
              status: targetMembershipStatus,
              invitedById: invitation.invitedById,
              ...(alreadyVerified ? { joinedAt: now } : {}),
            },
          });
        } else {
          await tx.membership.create({
            data: {
              companyId: invitation.companyId,
              userId: existingUser.id,
              role: invitation.role,
              status: targetMembershipStatus,
              invitedById: invitation.invitedById,
              ...(alreadyVerified ? { joinedAt: now } : {}),
            },
          });
        }

        if (rawVerificationToken) {
          await tx.emailVerificationToken.create({
            data: {
              userId: existingUser.id,
              companyId: invitation.companyId,
              email: existingUser.email,
              purpose: 'EMPLOYEE_INVITATION',
              tokenHash: hashToken(rawVerificationToken),
              expiresAt: new Date(
                now.getTime() + env.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000,
              ),
            },
          });
        }
      });

      let emailDelivery: EmailDeliveryResult | undefined;
      if (rawVerificationToken) {
        const verificationUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawVerificationToken)}`;
        emailDelivery = await this.emailService.sendVerificationEmail({
          to: existingUser.email,
          recipientName: existingUser.displayName,
          companyName: invitation.company.name,
          verificationUrl,
          purpose: 'EMPLOYEE_INVITATION',
          expiresHours: env.VERIFICATION_TOKEN_EXPIRES_HOURS,
        });
      }

      return {
        accepted: true,
        companyName: invitation.company.name,
        role: invitation.role,
        membershipStatus: targetMembershipStatus,
        verificationRequired: !alreadyVerified,
        ...(emailDelivery ? { emailDelivery } : {}),
      };
    }

    // Case 2: Brand-new employee account registration via invitation
    if (!input.displayName || input.displayName.trim().length < 2) {
      throw badRequest('Please provide your full name to create your account', undefined, 'NAME_REQUIRED');
    }
    if (!input.password) {
      throw badRequest('Please create a strong password for your account', undefined, 'PASSWORD_REQUIRED');
    }

    const passwordHash = await hashPassword(input.password);
    const rawVerificationToken = generateSecureToken(32);
    const verificationTokenHash = hashToken(rawVerificationToken);
    const verificationExpiresAt = new Date(
      now.getTime() + env.VERIFICATION_TOKEN_EXPIRES_HOURS * 60 * 60 * 1000,
    );

    await this.db.$transaction(async (tx) => {
      const claim = await tx.invitation.updateMany({
        where: { id: invitation.id, status: 'PENDING' },
        data: {
          status: 'ACCEPTED',
          acceptedAt: now,
        },
      });
      if (claim.count !== 1) {
        throw conflict('This invitation has already been accepted', undefined, 'INVITATION_ACCEPTED');
      }

      const newUser = await tx.user.create({
        data: {
          email: invitation.email,
          passwordHash,
          displayName: input.displayName!.trim(),
          avatarColor: pickAvatarColor(invitation.email),
          platformRole: 'USER',
          status: 'PENDING',
        },
      });

      await tx.invitation.update({
        where: { id: invitation.id },
        data: { acceptedByUserId: newUser.id },
      });

      await tx.membership.create({
        data: {
          companyId: invitation.companyId,
          userId: newUser.id,
          role: invitation.role,
          status: 'PENDING_VERIFICATION',
          invitedById: invitation.invitedById,
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: newUser.id,
          companyId: invitation.companyId,
          email: newUser.email,
          purpose: 'EMPLOYEE_INVITATION',
          tokenHash: verificationTokenHash,
          expiresAt: verificationExpiresAt,
        },
      });
    });

    const verificationUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/verify-email?token=${encodeURIComponent(rawVerificationToken)}`;
    const emailDelivery = await this.emailService.sendVerificationEmail({
      to: invitation.email,
      recipientName: input.displayName.trim(),
      companyName: invitation.company.name,
      verificationUrl,
      purpose: 'EMPLOYEE_INVITATION',
      expiresHours: env.VERIFICATION_TOKEN_EXPIRES_HOURS,
    });

    return {
      accepted: true,
      companyName: invitation.company.name,
      role: invitation.role,
      membershipStatus: 'PENDING_VERIFICATION',
      verificationRequired: true,
      emailDelivery,
    };
  }
}

export const invitationsService = new InvitationsService();
