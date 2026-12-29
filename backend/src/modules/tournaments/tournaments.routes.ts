import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { GameManager } from '../../game-engine/game-manager.js';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import {
  requireActiveCompany as defaultRequireActiveCompany,
  requireCompanyRole,
} from '../../middleware/tenant.js';
import { validateBody, validateParams, validateQuery } from '../../middleware/validate.js';
import { createTournamentsController } from './tournaments.controller.js';
import {
  createTournamentRoomSchema,
  createTournamentSchema,
  listTournamentsQuerySchema,
  tournamentIdParamsSchema,
  updateTournamentSchema,
} from './tournaments.schemas.js';
import type { TournamentsService } from './tournaments.service.js';

export function createTournamentsRouter(options?: {
  service?: TournamentsService;
  manager?: GameManager;
  db?: PrismaClient;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createTournamentsController({
    service: options?.service,
    manager: options?.manager,
    db: options?.db,
  });
  const authGuard = options?.authenticate ?? defaultAuthenticate;
  const tenantGuard = options?.requireActiveCompany ?? defaultRequireActiveCompany;

  router.use(authGuard, tenantGuard);

  // Employee & Admin read/participate endpoints
  router.get('/', validateQuery(listTournamentsQuerySchema), controller.list);
  router.get('/:id', validateParams(tournamentIdParamsSchema), controller.getById);
  router.post('/:id/register', validateParams(tournamentIdParamsSchema), controller.register);
  router.delete('/:id/register', validateParams(tournamentIdParamsSchema), controller.withdraw);

  // Admin-only management endpoints
  router.post(
    '/',
    requireCompanyRole('COMPANY_ADMIN'),
    validateBody(createTournamentSchema),
    controller.create,
  );
  router.patch(
    '/:id',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(tournamentIdParamsSchema),
    validateBody(updateTournamentSchema),
    controller.update,
  );
  router.post(
    '/:id/start',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(tournamentIdParamsSchema),
    controller.start,
  );
  router.post(
    '/:id/cancel',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(tournamentIdParamsSchema),
    controller.cancel,
  );
  router.post(
    '/:id/complete',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(tournamentIdParamsSchema),
    controller.complete,
  );
  router.post(
    '/:id/rooms',
    requireCompanyRole('COMPANY_ADMIN'),
    validateParams(tournamentIdParamsSchema),
    validateBody(createTournamentRoomSchema),
    controller.createRoom,
  );

  return router;
}

export const tournamentsRouter = createTournamentsRouter();

