import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import {
  gameManager as defaultGameManager,
  type GameManager,
  type PlayerIdentity,
} from '../../game-engine/game-manager.js';
import type { ApiResponse } from '../../types/index.js';
import { forbidden, unauthorized } from '../../utils/errors.js';

async function resolvePlayerIdentity(
  req: Request,
  db: PrismaClient,
): Promise<PlayerIdentity> {
  if (!req.auth || !req.tenant) {
    throw unauthorized('Active authenticated workspace is required');
  }
  const user = await db.user.findUnique({
    where: { id: req.auth.userId },
    select: { id: true, displayName: true, avatarColor: true, avatarUrl: true },
  });
  if (!user) {
    throw forbidden('User account not found');
  }
  return {
    userId: user.id,
    companyId: req.tenant.companyId,
    membershipId: req.tenant.membershipId,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
  };
}

export function createRoomsController(options?: {
  db?: PrismaClient;
  manager?: GameManager;
}) {
  const db = options?.db ?? defaultPrisma;
  const manager = options?.manager ?? defaultGameManager;

  return {
    createRoom: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const player = await resolvePlayerIdentity(req, db);
        const room = await manager.createRoom(player, req.body as {
          name: string;
          maxPlayers?: number;
          roundDurationSeconds?: number;
        });
        res.status(201).json({ success: true, data: { room } });
      } catch (error) {
        next(error);
      }
    },

    listRooms: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const rooms = await manager.listCompanyRooms(req.tenant.companyId);
        res.status(200).json({ success: true, data: { rooms } });
      } catch (error) {
        next(error);
      }
    },

    getRoomById: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const room = manager.getRoomForCompany(req.tenant.companyId, {
          roomId: String(req.params.id),
        });
        res.status(200).json({ success: true, data: { room } });
      } catch (error) {
        next(error);
      }
    },

    getRoomByCode: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        if (!req.tenant) throw forbidden('Active workspace required');
        const room = manager.getRoomForCompany(req.tenant.companyId, {
          roomCode: String(req.params.code),
        });
        res.status(200).json({ success: true, data: { room } });
      } catch (error) {
        next(error);
      }
    },

    joinRoomByCode: async (
      req: Request,
      res: Response<ApiResponse<unknown>>,
      next: NextFunction,
    ): Promise<void> => {
      try {
        const player = await resolvePlayerIdentity(req, db);
        const { code } = req.body as { code: string };
        const result = await manager.joinRoom(player, { roomCode: code }, null);
        res.status(200).json({ success: true, data: { room: result.ack.room } });
      } catch (error) {
        next(error);
      }
    },
  };
}

