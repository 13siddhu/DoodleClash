import type { NextFunction, Request, Response } from 'express';
import { extractBearerToken } from '../../middleware/authenticate.js';
import type { ApiResponse } from '../../types/index.js';
import { forbidden, unauthorized } from '../../utils/errors.js';
import { verifyAccessToken } from '../../utils/jwt.js';
import type {
  AcceptInvitationInput,
  BulkInvitationInput,
  CreateInvitationInput,
  ListInvitationsQuery,
} from './invitations.schemas.js';
import {
  invitationsService as defaultInvitationsService,
  type InvitationsService,
} from './invitations.service.js';

export function createInvitationsController(
  service: InvitationsService = defaultInvitationsService,
) {
  return {
    create: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth || !req.tenant) throw forbidden('Active admin workspace required');
        const result = await service.createInvitation(
          req.tenant.companyId,
          req.auth.userId,
          req.body as CreateInvitationInput,
        );
        res.status(201).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    createBulk: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth || !req.tenant) throw forbidden('Active admin workspace required');
        const result = await service.createBulkInvitations(
          req.tenant.companyId,
          req.auth.userId,
          req.body as BulkInvitationInput,
        );
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    list: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active admin workspace required');
        const invitations = await service.listInvitations(
          req.tenant.companyId,
          req.query as ListInvitationsQuery,
        );
        res.status(200).json({ success: true, data: { invitations } });
      } catch (error) {
        next(error);
      }
    },

    resend: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const result = await service.resendInvitation(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    revoke: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active admin workspace required');
        const invitation = await service.revokeInvitation(
          req.tenant.companyId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { invitation } });
      } catch (error) {
        next(error);
      }
    },

    verify: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const result = await service.verifyInvitation(String(req.params.token));
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    accept: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        let authenticatedUser: { userId: string; email: string } | undefined;
        const bearer = extractBearerToken(req.headers.authorization);
        if (bearer) {
          try {
            const payload = verifyAccessToken(bearer);
            authenticatedUser = { userId: payload.sub, email: payload.email };
          } catch {
            // Fall through to password verification if optional header is stale
          }
        }

        const result = await service.acceptInvitation(
          req.body as AcceptInvitationInput,
          authenticatedUser,
        );
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },
  };
}
