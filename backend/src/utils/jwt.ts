import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { PlatformRoleType } from '../types/index.js';
import { AppError, unauthorized } from './errors.js';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  platformRole: PlatformRoleType;
  activeCompanyId?: string;
  typ: 'access';
}

function getAccessSecret(): string {
  if (!env.JWT_ACCESS_SECRET) {
    throw new AppError(
      500,
      'JWT_NOT_CONFIGURED',
      'JWT_ACCESS_SECRET is not configured on the server',
    );
  }
  return env.JWT_ACCESS_SECRET;
}

export function signAccessToken(input: {
  userId: string;
  email: string;
  platformRole: PlatformRoleType;
  activeCompanyId?: string;
}): string {
  const secret = getAccessSecret();
  const payload: AccessTokenPayload = {
    sub: input.userId,
    email: input.email,
    platformRole: input.platformRole,
    ...(input.activeCompanyId ? { activeCompanyId: input.activeCompanyId } : {}),
    typ: 'access',
  };

  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'doodle-clash-api',
    audience: 'doodle-clash-web',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const secret = getAccessSecret();
  try {
    const decoded = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: 'doodle-clash-api',
      audience: 'doodle-clash-web',
    });

    if (typeof decoded === 'string' || decoded.typ !== 'access' || typeof decoded.sub !== 'string') {
      throw unauthorized('Invalid access token', 'INVALID_TOKEN');
    }

    return {
      sub: decoded.sub,
      email: String(decoded.email),
      platformRole: decoded.platformRole === 'PLATFORM_ADMIN' ? 'PLATFORM_ADMIN' : 'USER',
      ...(typeof decoded.activeCompanyId === 'string'
        ? { activeCompanyId: decoded.activeCompanyId }
        : {}),
      typ: 'access',
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    if (error instanceof jwt.TokenExpiredError) {
      throw unauthorized('Access token has expired', 'TOKEN_EXPIRED');
    }
    throw unauthorized('Invalid access token', 'INVALID_TOKEN');
  }
}
