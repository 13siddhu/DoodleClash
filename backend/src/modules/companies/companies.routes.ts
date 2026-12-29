import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import {
  requireActiveCompany as defaultRequireActiveCompany,
  requireCompanyRole,
} from '../../middleware/tenant.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { createCompaniesController } from './companies.controller.js';
import {
  listMembersQuerySchema,
  memberIdParamsSchema,
  updateCompanySchema,
  updateMemberSchema,
} from './companies.schemas.js';
import type { CompaniesService } from './companies.service.js';

export function createCompaniesRouter(options?: {
  service?: CompaniesService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createCompaniesController(options?.service);
  const authGuard = options?.authenticate ?? defaultAuthenticate;
  const tenantGuard = options?.requireActiveCompany ?? defaultRequireActiveCompany;

  router.use(authGuard, tenantGuard);

  // Any active company member can view their own workspace profile
  router.get('/current', controller.getCurrent);

  // Admin-only workspace management endpoints
  router.patch(
    '/current',
    requireCompanyRole('COMPANY_ADMIN'),
    validateBody(updateCompanySchema),
    controller.updateCurrent,
  );
  router.get(
    '/current/members',
    requireCompanyRole('COMPANY_ADMIN'),
    validateQuery(listMembersQuerySchema),
    controller.listMembers,
  );
  router.get(
    '/current/members/:id',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(memberIdParamsSchema),
    controller.getMember,
  );
  router.patch(
    '/current/members/:id',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(memberIdParamsSchema),
    validateBody(updateMemberSchema),
    controller.updateMember,
  );

  return router;
}

export const companiesRouter = createCompaniesRouter();
