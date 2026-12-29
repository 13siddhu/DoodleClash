import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import type { ApiResponse } from '../../types/index.js';
import { unauthorized } from '../../utils/errors.js';
import type {
  LoginInput,
  RegisterCompanyInput,
  ResendVerificationInput,
  UpdateProfileInput,
  VerifyEmailInput,
} from './auth.schemas.js';
import { authService as defaultAuthService, type AuthService } from './auth.service.js';

export const REFRESH_COOKIE_NAME = 'dc_refresh_token';

function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/api/v1/auth',
  });
}

function getRequestMeta(req: Request): { userAgent?: string; ipAddress?: string } {
  const userAgent = req.headers['user-agent'];
  const ipAddress = req.ip;
  return {
    ...(typeof userAgent === 'string' ? { userAgent } : {}),
    ...(typeof ipAddress === 'string' ? { ipAddress } : {}),
  };
}

export function createAuthController(service: AuthService = defaultAuthService) {
  return {
    registerCompany: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const result = await service.registerCompany(req.body as RegisterCompanyInput);
        res.status(201).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    verifyEmail: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const result = await service.verifyEmail(req.body as VerifyEmailInput);
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    resendVerification: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const result = await service.resendVerification(req.body as ResendVerificationInput);
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    login: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const session = await service.login(req.body as LoginInput, getRequestMeta(req));
        setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
        res.status(200).json({
          success: true,
          data: {
            accessToken: session.accessToken,
            expiresIn: session.expiresIn,
            user: session.user,
            memberships: session.memberships,
            activeCompanyId: session.activeCompanyId,
          },
        });
      } catch (error) {
        next(error);
      }
    },

    refresh: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
        const session = await service.refresh(rawCookie, getRequestMeta(req));
        setRefreshCookie(res, session.refreshToken, session.refreshTokenExpiresAt);
        res.status(200).json({
          success: true,
          data: {
            accessToken: session.accessToken,
            expiresIn: session.expiresIn,
            user: session.user,
            memberships: session.memberships,
            activeCompanyId: session.activeCompanyId,
          },
        });
      } catch (error) {
        clearRefreshCookie(res);
        next(error);
      }
    },

    logout: async (
      req: Request,
      res: Response<ApiResponse<{ loggedOut: true }>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const rawCookie = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
        await service.logout(rawCookie);
        clearRefreshCookie(res);
        res.status(200).json({ success: true, data: { loggedOut: true } });
      } catch (error) {
        next(error);
      }
    },

    me: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth) throw unauthorized();
        const headerCompanyId = req.headers['x-company-id'];
        const requestedCompanyId =
          typeof headerCompanyId === 'string' && headerCompanyId.trim().length > 0
            ? headerCompanyId.trim()
            : req.auth.tokenCompanyId;
        const result = await service.getMe(req.auth.userId, requestedCompanyId);
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    updateMe: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth) throw unauthorized();
        const user = await service.updateMe(req.auth.userId, req.body as UpdateProfileInput);
        res.status(200).json({ success: true, data: { user } });
      } catch (error) {
        next(error);
      }
    },
  };
}
