import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import { gameManager as defaultGameManager, type GameManager } from '../../game-engine/game-manager.js';
import type { ApiResponse } from '../../types/index.js';
import { forbidden, unauthorized } from '../../utils/errors.js';
import type {
  CreateTournamentInput,
  CreateTournamentRoomInput,
  ListTournamentsQuery,
  UpdateTournamentInput,
} from './tournaments.schemas.js';
import {
  tournamentsService as defaultTournamentsService,
  type TournamentsService,
} from './tournaments.service.js';

export function createTournamentsController(options?: {
  service?: TournamentsService;
  manager?: GameManager;
  db?: PrismaClient;
}) {
  const service = options?.service ?? defaultTournamentsService;
  const manager = options?.manager ?? defaultGameManager;
  const db = options?.db ?? defaultPrisma;

  return {
    create: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.createTournament(
          req.tenant.companyId,
          req.auth.userId,
          req.body as CreateTournamentInput,
        );
        res.status(201).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    list: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournaments = await service.listTournaments(
          req.tenant.companyId,
          req.auth.userId,
          req.query as ListTournamentsQuery,
        );
        res.status(200).json({ success: true, data: { tournaments } });
      } catch (error) {
        next(error);
      }
    },

    getById: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.getTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    update: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.updateTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
          req.body as UpdateTournamentInput,
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    register: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.registerParticipant(
          req.tenant.companyId,
          req.auth.userId,
          req.tenant.membershipId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    withdraw: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.withdrawParticipant(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    start: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.startTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    cancel: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.cancelTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    complete: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.completeTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        res.status(200).json({ success: true, data: { tournament } });
      } catch (error) {
        next(error);
      }
    },

    createRoom: async (req: Request, res: Response<ApiResponse<unknown>>, next: NextFunction) => {
      try {
        if (!req.auth || !req.tenant) throw unauthorized();
        const tournament = await service.getTournament(
          req.tenant.companyId,
          req.auth.userId,
          String(req.params.id),
        );
        if (tournament.status !== 'IN_PROGRESS') {
          throw forbidden('Tournament must be active (IN_PROGRESS) before creating match rooms');
        }
        const user = await db.user.findUnique({
          where: { id: req.auth.userId },
          select: { id: true, displayName: true, avatarColor: true, avatarUrl: true },
        });
        if (!user) throw forbidden('User not found');

        const body = req.body as CreateTournamentRoomInput;
        const roomName =
          body.name ??
          (body.groupNumber
            ? `${tournament.name} — Group ${body.groupNumber}`
            : `${tournament.name} Match`);

        const room = await manager.createRoom(
          {
            userId: user.id,
            companyId: req.tenant.companyId,
            membershipId: req.tenant.membershipId,
            displayName: user.displayName,
            avatarColor: user.avatarColor,
            avatarUrl: user.avatarUrl,
          },
          {
            name: roomName.slice(0, 80),
            maxPlayers: body.maxPlayers,
            roundDurationSeconds: body.roundDurationSeconds,
            mode: 'TOURNAMENT',
            tournamentId: tournament.id,
          },
        );

        res.status(201).json({ success: true, data: { room } });
      } catch (error) {
        next(error);
      }
    },
  };
}

