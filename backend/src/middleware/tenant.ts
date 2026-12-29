import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/prisma.js';
import type { CompanyRoleType } from '../types/index.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export type TenantPrismaLike = Pick<PrismaClient, 'membership'>;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the authenticated user's active company workspace strictly from the
 * database `memberships` table.
 *
 * Security guarantees:
 * - Never trusts `companyId` from request body or query params.
 * - Accepts an explicit workspace switch only via `X-Company-Id` header, and
 *   always validates an ACTIVE membership + ACTIVE company in PostgreSQL.
 * - Supports users who belong to multiple companies.
 */
export function createRequireActiveCompany(db: TenantPrismaLike = defaultPrisma) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw unauthorized('Authentication required');
      }

      const headerCompanyId = req.headers['x-company-id'];
      const requestedCompanyId =
        typeof headerCompanyId === 'string' && headerCompanyId.trim().length > 0
          ? headerCompanyId.trim()
          : req.auth.tokenCompanyId;

      if (requestedCompanyId && !UUID_REGEX.test(requestedCompanyId)) {
        throw forbidden('Invalid company workspace identifier', 'INVALID_COMPANY_CONTEXT');
      }

      const membership = requestedCompanyId
        ? await db.membership.findUnique({
            where: {
              companyId_userId: {
                companyId: requestedCompanyId,
                userId: req.auth.userId,
              },
            },
            include: {
              company: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  status: true,
                },
              },
            },
          })
        : await db.membership.findFirst({
            where: {
              userId: req.auth.userId,
              status: 'ACTIVE',
              company: {
                status: 'ACTIVE',
              },
            },
            orderBy: { joinedAt: 'asc' },
            include: {
              company: {
                select: {
                  id: true,
                  name: true,
                  slug: true,
                  status: true,
                },
              },
            },
          });

      if (!membership) {
        throw forbidden(
          'You do not have an active membership in this company workspace',
          'MEMBERSHIP_REQUIRED',
        );
      }

      if (membership.status !== 'ACTIVE') {
        throw forbidden(
          `Your membership in this workspace is ${membership.status.toLowerCase()}`,
          'MEMBERSHIP_INACTIVE',
        );
      }

      if (membership.company.status !== 'ACTIVE') {
        throw forbidden(
          `This company workspace is currently ${membership.company.status.toLowerCase()}`,
          'COMPANY_INACTIVE',
        );
      }

      req.tenant = {
        companyId: membership.company.id,
        companyName: membership.company.name,
        companySlug: membership.company.slug,
        companyStatus: membership.company.status,
        membershipId: membership.id,
        role: membership.role,
        membershipStatus: membership.status,
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireCompanyRole(...allowedRoles: CompanyRoleType[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(unauthorized('Authentication required'));
      return;
    }
    if (!req.tenant) {
      next(forbidden('Active company workspace context is required', 'COMPANY_CONTEXT_REQUIRED'));
      return;
    }
    if (!allowedRoles.includes(req.tenant.role)) {
      next(
        forbidden(
          'You do not have permission to perform this company administration action',
          'INSUFFICIENT_COMPANY_ROLE',
        ),
      );
      return;
    }
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.auth) {
    next(unauthorized('Authentication required'));
    return;
  }
  if (req.auth.platformRole !== 'PLATFORM_ADMIN') {
    next(forbidden('Platform administrator access is required', 'PLATFORM_ADMIN_REQUIRED'));
    return;
  }
  next();
}

export const requireActiveCompany = createRequireActiveCompany();
