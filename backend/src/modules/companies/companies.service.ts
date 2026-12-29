import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import { badRequest, notFound } from '../../utils/errors.js';
import type {
  ListMembersQuery,
  UpdateCompanyInput,
  UpdateMemberInput,
} from './companies.schemas.js';

export interface CompanyProfileResponse {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  logoUrl: string | null;
  timezone: string;
  status: string;
  emailVerifiedAt: string | null;
  createdAt: string;
  stats: {
    activeMembers: number;
    pendingMembers: number;
    suspendedMembers: number;
    adminCount: number;
    pendingInvitations: number;
  };
}

export interface CompanyMemberDTO {
  id: string;
  userId: string;
  role: string;
  status: string;
  joinedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    avatarColor: string;
    emailVerifiedAt: string | null;
    lastLoginAt: string | null;
    status: string;
  };
}

function serializeMember(m: {
  id: string;
  userId: string;
  role: string;
  status: string;
  joinedAt: Date | null;
  createdAt: Date;
  user: {
    id: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    avatarColor: string;
    emailVerifiedAt: Date | null;
    lastLoginAt: Date | null;
    status: string;
  };
}): CompanyMemberDTO {
  return {
    id: m.id,
    userId: m.userId,
    role: m.role,
    status: m.status,
    joinedAt: m.joinedAt ? m.joinedAt.toISOString() : null,
    createdAt: m.createdAt.toISOString(),
    user: {
      id: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      avatarUrl: m.user.avatarUrl,
      avatarColor: m.user.avatarColor,
      emailVerifiedAt: m.user.emailVerifiedAt ? m.user.emailVerifiedAt.toISOString() : null,
      lastLoginAt: m.user.lastLoginAt ? m.user.lastLoginAt.toISOString() : null,
      status: m.user.status,
    },
  };
}

export class CompaniesService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async getCurrentCompany(companyId: string): Promise<CompanyProfileResponse> {
    const company = await this.db.company.findUnique({ where: { id: companyId } });
    if (!company) {
      throw notFound('Company workspace not found');
    }

    const [activeMembers, pendingMembers, suspendedMembers, adminCount, pendingInvitations] =
      await Promise.all([
        this.db.membership.count({ where: { companyId, status: 'ACTIVE' } }),
        this.db.membership.count({ where: { companyId, status: 'PENDING_VERIFICATION' } }),
        this.db.membership.count({ where: { companyId, status: 'SUSPENDED' } }),
        this.db.membership.count({
          where: { companyId, status: 'ACTIVE', role: 'COMPANY_ADMIN' },
        }),
        this.db.invitation.count({
          where: {
            companyId,
            status: 'PENDING',
            expiresAt: { gt: new Date() },
          },
        }),
      ]);

    return {
      id: company.id,
      name: company.name,
      slug: company.slug,
      domain: company.domain,
      logoUrl: company.logoUrl,
      timezone: company.timezone,
      status: company.status,
      emailVerifiedAt: company.emailVerifiedAt ? company.emailVerifiedAt.toISOString() : null,
      createdAt: company.createdAt.toISOString(),
      stats: {
        activeMembers,
        pendingMembers,
        suspendedMembers,
        adminCount,
        pendingInvitations,
      },
    };
  }

  async updateCurrentCompany(
    companyId: string,
    input: UpdateCompanyInput,
  ): Promise<CompanyProfileResponse> {
    await this.db.company.update({
      where: { id: companyId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.domain !== undefined ? { domain: input.domain } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
      },
    });
    return this.getCurrentCompany(companyId);
  }

  async listMembers(companyId: string, query: ListMembersQuery): Promise<CompanyMemberDTO[]> {
    const search = query.search?.trim();

    const members = await this.db.membership.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.role ? { role: query.role } : {}),
        ...(search
          ? {
              user: {
                OR: [
                  { displayName: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                ],
              },
            }
          : {}),
      },
      orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarColor: true,
            emailVerifiedAt: true,
            lastLoginAt: true,
            status: true,
          },
        },
      },
    });

    return members.map(serializeMember);
  }

  async getMember(companyId: string, membershipId: string): Promise<CompanyMemberDTO> {
    // Strictly scoped to companyId so cross-company IDs always return 404 (no leak).
    const member = await this.db.membership.findFirst({
      where: { id: membershipId, companyId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarColor: true,
            emailVerifiedAt: true,
            lastLoginAt: true,
            status: true,
          },
        },
      },
    });

    if (!member) {
      throw notFound('Employee membership not found in this workspace');
    }

    return serializeMember(member);
  }

  async updateMember(
    companyId: string,
    membershipId: string,
    input: UpdateMemberInput,
  ): Promise<CompanyMemberDTO> {
    const existing = await this.db.membership.findFirst({
      where: { id: membershipId, companyId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarColor: true,
            emailVerifiedAt: true,
            lastLoginAt: true,
            status: true,
          },
        },
      },
    });

    if (!existing) {
      throw notFound('Employee membership not found in this workspace');
    }

    if (
      input.status === 'ACTIVE' &&
      existing.status === 'PENDING_VERIFICATION' &&
      !existing.user.emailVerifiedAt
    ) {
      throw badRequest(
        'Cannot activate a member before their email address has been verified',
        undefined,
        'EMAIL_NOT_VERIFIED',
      );
    }

    const willLoseAdmin =
      existing.role === 'COMPANY_ADMIN' &&
      existing.status === 'ACTIVE' &&
      ((input.role && input.role !== 'COMPANY_ADMIN') ||
        (input.status && input.status !== 'ACTIVE'));

    if (willLoseAdmin) {
      const activeAdminCount = await this.db.membership.count({
        where: { companyId, role: 'COMPANY_ADMIN', status: 'ACTIVE' },
      });
      if (activeAdminCount <= 1) {
        throw badRequest(
          'A company must retain at least one active Company Admin',
          undefined,
          'LAST_ADMIN_PROTECTED',
        );
      }
    }

    const updated = await this.db.membership.update({
      where: { id: existing.id },
      data: {
        ...(input.role !== undefined ? { role: input.role } : {}),
        ...(input.status !== undefined
          ? {
              status: input.status,
              ...(input.status === 'ACTIVE' && !existing.joinedAt ? { joinedAt: new Date() } : {}),
            }
          : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarColor: true,
            emailVerifiedAt: true,
            lastLoginAt: true,
            status: true,
          },
        },
      },
    });

    return serializeMember(updated);
  }
}

export const companiesService = new CompaniesService();
