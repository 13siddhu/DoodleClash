import type { NextFunction, Request, Response } from 'express';
import type { ApiResponse } from '../../types/index.js';
import { unauthorized } from '../../utils/errors.js';
import type {
  CreateScheduleInput,
  HistoryQuery,
  UpdateScheduleInput,
} from './game-events.schemas.js';
import {
  gameEventsService as defaultGameEventsService,
  type GameEventsService,
} from './game-events.service.js';

export function createGameEventsController(
  service: GameEventsService = defaultGameEventsService,
) {
  return {
    listSchedules: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedules = await service.listSchedules(req.tenant.companyId, req.auth.userId);
        res.status(200).json({ success: true, data: { schedules } });
      } catch (error) {
        next(error);
      }
    },

    createSchedule: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedule = await service.createSchedule(
          req.tenant.companyId,
          req.auth.userId,
          req.body as CreateScheduleInput,
        );
        res.status(201).json({ success: true, data: { schedule } });
      } catch (error) {
        next(error);
      }
    },

    updateSchedule: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedule = await service.updateSchedule(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
          req.body as UpdateScheduleInput,
        );
        res.status(200).json({ success: true, data: { schedule } });
      } catch (error) {
        next(error);
      }
    },

    cancelSchedule: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedule = await service.cancelSchedule(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { schedule } });
      } catch (error) {
        next(error);
      }
    },

    registerSchedule: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedule = await service.registerForSchedule(
          req.tenant.companyId,
          req.auth.userId,
          req.tenant.membershipId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { schedule } });
      } catch (error) {
        next(error);
      }
    },

    withdrawSchedule: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const schedule = await service.withdrawFromSchedule(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { schedule } });
      } catch (error) {
        next(error);
      }
    },

    getHistory: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const q = req.query as unknown as HistoryQuery;
        const scope = q.scope === 'me' ? 'me' : 'company';
        const limit = Number(q.limit ?? 20);
        const history = await service.getGameHistory(
          req.tenant.companyId,
          req.auth.userId,
          scope,
          limit,
        );
        res.status(200).json({ success: true, data: { scope, history } });
      } catch (error) {
        next(error);
      }
    },

    getHistoryDetail: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const game = await service.getGameHistoryDetail(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { game } });
      } catch (error) {
        next(error);
      }
    },

    getAdminDashboard: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const dashboard = await service.getAdminDashboard(req.tenant.companyId, req.auth.userId);
        res.status(200).json({ success: true, data: dashboard });
      } catch (error) {
        next(error);
      }
    },

    getEmployeeDashboard: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const dashboard = await service.getEmployeeDashboard(req.tenant.companyId, req.auth.userId);
        res.status(200).json({ success: true, data: dashboard });
      } catch (error) {
        next(error);
      }
    },
  };
}

