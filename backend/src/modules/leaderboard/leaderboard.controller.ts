import type { NextFunction, Request, Response } from 'express';
import type { ApiResponse } from '../../types/index.js';
import { forbidden, unauthorized } from '../../utils/errors.js';
import type { LeaderboardQuery } from './leaderboard.schemas.js';
import {
  leaderboardService as defaultLeaderboardService,
  type LeaderboardService,
} from './leaderboard.service.js';

export function createLeaderboardController(
  service: LeaderboardService = defaultLeaderboardService,
) {
  return {
    getCompanyLeaderboard: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const q = req.query as unknown as LeaderboardQuery;
        const period = q.period ?? 'all';
        const limit = Number(q.limit ?? 50);
        const offset = Number(q.offset ?? 0);
        const result = await service.getCompanyLeaderboard(
          req.tenant.companyId,
          period,
          limit,
          offset,
        );
        res.status(200).json({ success: true, data: result });
      } catch (error) {
        next(error);
      }
    },

    getMyStats: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const q = req.query as unknown as LeaderboardQuery;
        const period = q.period ?? 'all';
        const stats = await service.getPlayerStats(
          req.tenant.companyId,
          req.auth.userId,
          period,
        );
        res.status(200).json({ success: true, data: { period, stats } });
      } catch (error) {
        next(error);
      }
    },
  };
}

