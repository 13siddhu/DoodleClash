import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/prisma.js';
import { unauthorized } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export type AuthPrismaLike = Pick<PrismaClient, 'user'>;

export function extractBearerToken(authorizationHeader?: string): string | null {
  if (!authorizationHeader) return null;
  const parts = authorizationHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0]?.toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export function createAuthenticateMiddleware(db: AuthPrismaLike = defaultPrisma) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        throw unauthorized('Missing or malformed Authorization header', 'AUTH_TOKEN_MISSING');
      }

      const payload = verifyAccessToken(token);

      const user = await db.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, platformRole: true, status: true },
      });

      if (!user) {
        throw unauthorized('User account no longer exists', 'USER_NOT_FOUND');
      }

      if (user.status === 'DISABLED') {
        throw unauthorized('This account has been disabled', 'ACCOUNT_DISABLED');
      }

      if (user.status === 'PENDING') {
        throw unauthorized('Please verify your email address before continuing', 'EMAIL_NOT_VERIFIED');
      }

      req.auth = {
        userId: user.id,
        email: user.email,
        platformRole: user.platformRole,
        ...(payload.activeCompanyId ? { tokenCompanyId: payload.activeCompanyId } : {}),
      };

      next();
    } catch (error) {
      next(error);
    }
  };
}

export const authenticate = createAuthenticateMiddleware();
