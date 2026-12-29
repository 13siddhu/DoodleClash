import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import {
  requireActiveCompany as defaultRequireActiveCompany,
  requireCompanyRole,
} from '../../middleware/tenant.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { createGameEventsController } from './game-events.controller.js';
import {
  createScheduleSchema,
  historyQuerySchema,
  idParamsSchema,
  updateScheduleSchema,
} from './game-events.schemas.js';
import type { GameEventsService } from './game-events.service.js';

export function createSchedulesRouter(options?: {
  service?: GameEventsService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const c = createGameEventsController(options?.service);
  router.use(options?.authenticate ?? defaultAuthenticate, options?.requireActiveCompany ?? defaultRequireActiveCompany);

  router.get('/', c.listSchedules);
  router.post('/:id/register', validateParams(idParamsSchema), c.registerSchedule);
  router.delete('/:id/register', validateParams(idParamsSchema), c.withdrawSchedule);

  router.post('/', requireCompanyRole('COMPANY_ADMIN'), validateBody(createScheduleSchema), c.createSchedule);
  router.patch('/:id', requireCompanyRole('COMPANY_ADMIN'), validateParams(idParamsSchema), validateBody(updateScheduleSchema), c.updateSchedule);
  router.post('/:id/cancel', requireCompanyRole('COMPANY_ADMIN'), validateParams(idParamsSchema), c.cancelSchedule);

  return router;
}

export function createHistoryRouter(options?: {
  service?: GameEventsService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const c = createGameEventsController(options?.service);
  router.use(options?.authenticate ?? defaultAuthenticate, options?.requireActiveCompany ?? defaultRequireActiveCompany);

  router.get('/', validateQuery(historyQuerySchema), c.getHistory);
  router.get('/:id', validateParams(idParamsSchema), c.getHistoryDetail);

  return router;
}

export function createDashboardRouter(options?: {
  service?: GameEventsService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const c = createGameEventsController(options?.service);
  router.use(options?.authenticate ?? defaultAuthenticate, options?.requireActiveCompany ?? defaultRequireActiveCompany);

  router.get('/admin', requireCompanyRole('COMPANY_ADMIN'), c.getAdminDashboard);
  router.get('/me', c.getEmployeeDashboard);

  return router;
}

export const schedulesRouter = createSchedulesRouter();
export const historyRouter = createHistoryRouter();
export const dashboardRouter = createDashboardRouter();

