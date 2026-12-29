import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { requireActiveCompany as defaultRequireActiveCompany } from '../../middleware/tenant.js';
import { validateQuery } from '../../middleware/validate.js';
import { createLeaderboardController } from './leaderboard.controller.js';
import { leaderboardQuerySchema } from './leaderboard.schemas.js';
import type { LeaderboardService } from './leaderboard.service.js';

export function createLeaderboardRouter(options?: {
  service?: LeaderboardService;
  authenticate?: RequestHandler;
  requireActiveCompany?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createLeaderboardController(options?.service);
  const authGuard = options?.authenticate ?? defaultAuthenticate;
  const tenantGuard = options?.requireActiveCompany ?? defaultRequireActiveCompany;

  router.use(authGuard, tenantGuard);

  router.get('/', validateQuery(leaderboardQuerySchema), controller.getCompanyLeaderboard);
  router.get('/me', validateQuery(leaderboardQuerySchema), controller.getMyStats);

  return router;
}

export const leaderboardRouter = createLeaderboardRouter();

