import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import {
  requireActiveCompany as defaultRequireActiveCompany,
  requireCompanyRole,
} from '../../middleware/tenant.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { createInvitationsController } from './invitations.controller.js';
import {
  acceptInvitationSchema,
  bulkInvitationSchema,
  createInvitationSchema,
  invitationIdParamsSchema,
  listInvitationsQuerySchema,
  verifyInvitationParamsSchema,
} from './invitations.schemas.js';
import type { InvitationsService } from './invitations.service.js';

export function createInvitationsRouter(options?: {
  service?: InvitationsService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createInvitationsController(options?.service);
  const authGuard = options?.authenticate ?? defaultAuthenticate;
  const tenantGuard = options?.requireActiveCompany ?? defaultRequireActiveCompany;

  // Public invitation verification and acceptance routes
  router.get(
    '/verify/:token',
    validateParams(verifyInvitationParamsSchema),
    controller.verify,
  );
  router.post('/accept', validateBody(acceptInvitationSchema), controller.accept);

  // Admin-only company invitation management routes
  router.use(authGuard, tenantGuard, requireCompanyRole('COMPANY_ADMIN'));

  router.post('/', validateBody(createInvitationSchema), controller.create);
  router.post('/bulk', validateBody(bulkInvitationSchema), controller.createBulk);
  router.get('/', validateQuery(listInvitationsQuerySchema), controller.list);
  router.post('/:id/resend', validateParams(invitationIdParamsSchema), controller.resend);
  router.delete('/:id', validateParams(invitationIdParamsSchema), controller.revoke);

  return router;
}

export const invitationsRouter = createInvitationsRouter();
