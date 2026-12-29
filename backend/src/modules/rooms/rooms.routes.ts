import { Router, type RequestHandler } from 'express';
import type { PrismaClient } from '@prisma/client';
import type { GameManager } from '../../game-engine/game-manager.js';
import {
  createRoomBodySchema,
  joinRoomBodySchema,
  roomCodeParamsSchema,
  roomIdParamsSchema,
} from '../../game-engine/schemas.js';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { requireActiveCompany as defaultRequireActiveCompany } from '../../middleware/tenant.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import { createRoomsController } from './rooms.controller.js';

export function createRoomsRouter(options?: {
  db?: PrismaClient;
  manager?: GameManager;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createRoomsController({
    db: options?.db,
    manager: options?.manager,
  });
  const authGuard = options?.authenticate ?? defaultAuthenticate;
  const tenantGuard = options?.requireActiveCompany ?? defaultRequireActiveCompany;

  // All room operations require authentication AND active company membership.
  router.use(authGuard, tenantGuard);

  router.post('/', validateBody(createRoomBodySchema), controller.createRoom);
  router.get('/', controller.listRooms);
  router.post('/join', validateBody(joinRoomBodySchema), controller.joinRoomByCode);
  router.get('/by-code/:code', validateParams(roomCodeParamsSchema), controller.getRoomByCode);
  router.get('/:id', validateParams(roomIdParamsSchema), controller.getRoomById);

  return router;
}

export const roomsRouter = createRoomsRouter();

