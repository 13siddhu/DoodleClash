import type { NextFunction, Request, Response } from 'express';
import type { ApiResponse } from '../../types/index.js';
import { forbidden } from '../../utils/errors.js';
import type {
  ListMembersQuery,
  UpdateCompanyInput,
  UpdateMemberInput,
} from './companies.schemas.js';
import {
  companiesService as defaultCompaniesService,
  type CompaniesService,
} from './companies.service.js';

export function createCompaniesController(service: CompaniesService = defaultCompaniesService) {
  return {
    getCurrent: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const company = await service.getCurrentCompany(req.tenant.companyId);
        res.status(200).json({
          success: true,
          data: {
            company,
            currentMembership: {
              id: req.tenant.membershipId,
              role: req.tenant.role,
              status: req.tenant.membershipStatus,
            },
          },
        });
      } catch (error) {
        next(error);
      }
    },

    updateCurrent: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const company = await service.updateCurrentCompany(
          req.tenant.companyId,
          req.body as UpdateCompanyInput,
        );
        res.status(200).json({ success: true, data: { company } });
      } catch (error) {
        next(error);
      }
    },

    listMembers: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const members = await service.listMembers(
          req.tenant.companyId,
          req.query as ListMembersQuery,
        );
        res.status(200).json({ success: true, data: { members } });
      } catch (error) {
        next(error);
      }
    },

    getMember: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const member = await service.getMember(req.tenant.companyId, String(req.params.id));
        res.status(200).json({ success: true, data: { member } });
      } catch (error) {
        next(error);
      }
    },

    updateMember: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const member = await service.updateMember(
          req.tenant.companyId,
          String(req.params.id),
          req.body as UpdateMemberInput,
        );
        res.status(200).json({ success: true, data: { member } });
      } catch (error) {
        next(error);
      }
    },
  };
}
