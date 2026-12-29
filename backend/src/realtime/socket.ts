import type http from 'node:http';
import type { PrismaClient } from '@prisma/client';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { env } from '../config/env.js';
import { prisma as defaultPrisma } from '../config/prisma.js';
import { gameManager as defaultGameManager, type GameManager, type PlayerIdentity } from '../game-engine/game-manager.js';
import {
  socketDrawClearSchema,
  socketDrawStrokeSchema,
  socketGameReadySchema,
  socketGameStartSchema,
  socketGuessSubmitSchema,
  socketNextRoundSchema,
  socketRoomJoinSchema,
  socketRoomLeaveSchema,
  socketWordSelectSchema,
} from '../game-engine/schemas.js';
import type {
  AckResult,
  ClientToServerEvents,
  ServerToClientEvents,
} from '../game-engine/types.js';
import { extractBearerToken } from '../middleware/authenticate.js';
import { AppError } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { SOCKET_EVENTS } from './events/index.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface SocketData {
  player: PlayerIdentity;
  activeRoomId: string | null;
}

type TypedIO = SocketIOServer<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type TypedSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

function toErrorAck(error: unknown): AckResult<never> {
  if (error instanceof AppError) {
    return {
      ok: false,
      error: { code: error.code, message: error.message },
    };
  }
  console.error('[socket] unexpected error:', error);
  return {
    ok: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected realtime error occurred' },
  };
}

function sendValidationError(
  ack: ((res: AckResult<any>) => void) | undefined,
  message: string,
): void {
  ack?.({
    ok: false,
    error: { code: 'VALIDATION_ERROR', message },
  });
}

function roomChannel(roomId: string): string {
  return `room:${roomId}`;
}

export function attachRealtimeServer(
  httpServer: http.Server,
  options?: {
    db?: PrismaClient;
    manager?: GameManager;
    corsOrigins?: string[];
  },
): TypedIO {
  const db = options?.db ?? defaultPrisma;
  const manager = options?.manager ?? defaultGameManager;

  const io: TypedIO = new SocketIOServer(httpServer, {
    cors: {
      origin: options?.corsOrigins ?? env.corsOrigins,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    maxHttpBufferSize: 64 * 1024, // 64 KB cap per packet
    pingTimeout: 20_000,
    pingInterval: 10_000,
  });

  // Wire authoritative GameManager broadcasts to Socket.IO room channels
  manager.setCallbacks({
    onRoomState: (roomId, state) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.ROOM_STATE, state);
    },
    onPlayerJoined: (roomId, player, playerCount) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.PLAYER_JOINED, {
        roomId,
        player,
        playerCount,
      });
    },
    onPlayerLeft: (roomId, userId, displayName, reason, playerCount) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.PLAYER_LEFT, {
        roomId,
        userId,
        displayName,
        reason,
        playerCount,
      });
    },
    onGameStarted: (roomId, totalRounds, drawOrder, state) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.GAME_STARTED, {
        roomId,
        totalRounds,
        drawOrder,
        state,
      });
    },
    onRoundStarted: (roomId, round, drawerSocketId, drawerWordOptions, drawerSecretWord) => {
      const channel = roomChannel(roomId);
      // Broadcast public round info (NO secret word / NO word options) to everyone except drawer socket.
      if (drawerSocketId) {
        io.to(channel).except(drawerSocketId).emit(SOCKET_EVENTS.ROUND_STARTED, {
          roomId,
          round,
        });
        io.to(drawerSocketId).emit(SOCKET_EVENTS.ROUND_STARTED, {
          roomId,
          round,
          ...(drawerWordOptions ? { drawerWordOptions } : {}),
          ...(drawerSecretWord ? { drawerSecretWord } : {}),
        });
      } else {
        io.to(channel).emit(SOCKET_EVENTS.ROUND_STARTED, { roomId, round });
      }
    },
    onRoundTimer: (roomId, roundId, remainingSeconds, endsAt, phase) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.ROUND_TIMER, {
        roomId,
        roundId,
        remainingSeconds,
        endsAt,
        phase,
        serverTime: new Date().toISOString(),
      });
    },
    onDrawCleared: (roomId, roundId, clearedByUserId) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.DRAW_CLEARED, {
        roomId,
        roundId,
        clearedByUserId,
      });
    },
    onGuessCorrect: (payload) => {
      io.to(roomChannel(payload.roomId)).emit(SOCKET_EVENTS.GUESS_CORRECT, payload);
    },
    onRoundEnded: (event) => {
      io.to(roomChannel(event.roomId)).emit(SOCKET_EVENTS.ROUND_ENDED, event);
    },
    onLeaderboardUpdated: (roomId, leaderboard) => {
      io.to(roomChannel(roomId)).emit(SOCKET_EVENTS.LEADERBOARD_UPDATED, {
        roomId,
        leaderboard,
      });
    },
    onGameEnded: (event) => {
      io.to(roomChannel(event.roomId)).emit(SOCKET_EVENTS.GAME_ENDED, event);
    },
  });

  // JWT + active company membership authentication middleware
  io.use(async (socket, next) => {
    try {
      const authToken =
        typeof socket.handshake.auth?.token === 'string'
          ? socket.handshake.auth.token
          : extractBearerToken(socket.handshake.headers.authorization);

      if (!authToken) {
        return next(new Error('AUTH_TOKEN_MISSING'));
      }

      const payload = verifyAccessToken(authToken);

      const user = await db.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          displayName: true,
          avatarColor: true,
          avatarUrl: true,
          status: true,
        },
      });

      if (!user || user.status !== 'ACTIVE') {
        return next(new Error('ACCOUNT_INACTIVE'));
      }

      const requestedCompanyId =
        typeof socket.handshake.auth?.companyId === 'string' &&
        socket.handshake.auth.companyId.trim().length > 0
          ? socket.handshake.auth.companyId.trim()
          : payload.activeCompanyId;

      if (requestedCompanyId && !UUID_REGEX.test(requestedCompanyId)) {
        return next(new Error('INVALID_COMPANY_CONTEXT'));
      }

      const membership = requestedCompanyId
        ? await db.membership.findUnique({
            where: {
              companyId_userId: {
                companyId: requestedCompanyId,
                userId: user.id,
              },
            },
            include: {
              company: { select: { id: true, status: true } },
            },
          })
        : await db.membership.findFirst({
            where: {
              userId: user.id,
              status: 'ACTIVE',
              company: { status: 'ACTIVE' },
            },
            orderBy: { joinedAt: 'asc' },
            include: {
              company: { select: { id: true, status: true } },
            },
          });

      if (!membership || membership.status !== 'ACTIVE' || membership.company.status !== 'ACTIVE') {
        return next(new Error('MEMBERSHIP_REQUIRED'));
      }

      socket.data.player = {
        userId: user.id,
        companyId: membership.company.id,
        membershipId: membership.id,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
      };
      socket.data.activeRoomId = null;
      return next();
    } catch {
      return next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket: TypedSocket) => {
    socket.emit(SOCKET_EVENTS.SYSTEM_CONNECTED, {
      message: 'Doodle Clash realtime gateway connected',
      timestamp: new Date().toISOString(),
    });

    socket.on(SOCKET_EVENTS.ROOM_JOIN, async (rawPayload, ack) => {
      const parsed = socketRoomJoinSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Provide a valid roomId or roomCode');
        return;
      }

      try {
        const previousRoomId = socket.data.activeRoomId;

        const { ack: joinData, replacedSocketId } = await manager.joinRoom(
          socket.data.player,
          parsed.data,
          socket.id,
        );

        // Leave previous room channel only when switching to a different room.
        if (previousRoomId && previousRoomId !== joinData.room.roomId) {
          await socket.leave(roomChannel(previousRoomId));
        }

        // Kick stale previous socket from the room channel so it stops receiving/sending room traffic
        if (replacedSocketId) {
          const oldSocket = io.sockets.sockets.get(replacedSocketId);
          if (oldSocket) {
            await oldSocket.leave(roomChannel(joinData.room.roomId));
            oldSocket.data.activeRoomId = null;
          }
        }

        await socket.join(roomChannel(joinData.room.roomId));
        socket.data.activeRoomId = joinData.room.roomId;

        ack?.({ ok: true, data: joinData });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.ROOM_LEAVE, async (rawPayload, ack) => {
      const parsed = socketRoomLeaveSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid roomId');
        return;
      }
      try {
        await manager.leaveRoom(parsed.data.roomId, socket.data.player.userId, socket.id);
        await socket.leave(roomChannel(parsed.data.roomId));
        if (socket.data.activeRoomId === parsed.data.roomId) {
          socket.data.activeRoomId = null;
        }
        ack?.({ ok: true, data: { left: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.GAME_READY, async (rawPayload, ack) => {
      const parsed = socketGameReadySchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid ready payload');
        return;
      }
      try {
        await manager.setReady(
          parsed.data.roomId,
          socket.data.player.userId,
          socket.id,
          parsed.data.ready,
        );
        ack?.({ ok: true, data: { ready: parsed.data.ready } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.GAME_START, async (rawPayload, ack) => {
      const parsed = socketGameStartSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid roomId');
        return;
      }
      try {
        await manager.startGame(parsed.data.roomId, socket.data.player.userId, socket.id);
        ack?.({ ok: true, data: { started: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.WORD_SELECT, async (rawPayload, ack) => {
      const parsed = socketWordSelectSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid word selection payload');
        return;
      }
      try {
        await manager.selectWord(
          parsed.data.roomId,
          socket.data.player.userId,
          socket.id,
          parsed.data.roundId,
          parsed.data.word,
        );
        ack?.({ ok: true, data: { selected: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.DRAW_STROKE, (rawPayload, ack) => {
      const parsed = socketDrawStrokeSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid drawing stroke payload');
        return;
      }
      try {
        const stroke = manager.submitStroke(
          parsed.data.roomId,
          socket.data.player.userId,
          socket.id,
          parsed.data,
        );
        socket.to(roomChannel(stroke.roomId)).emit(SOCKET_EVENTS.DRAW_STROKE, stroke);
        ack?.({ ok: true, data: { accepted: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.DRAW_CLEAR, (rawPayload, ack) => {
      const parsed = socketDrawClearSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid clear canvas payload');
        return;
      }
      try {
        manager.clearCanvas(
          parsed.data.roomId,
          socket.data.player.userId,
          socket.id,
          parsed.data.roundId,
        );
        ack?.({ ok: true, data: { cleared: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.GUESS_SUBMIT, async (rawPayload, ack) => {
      const parsed = socketGuessSubmitSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Guess must be between 1 and 80 characters');
        return;
      }
      try {
        const result = await manager.submitGuess(
          parsed.data.roomId,
          socket.data.player.userId,
          socket.id,
          parsed.data.roundId,
          parsed.data.guess,
        );

        if (!result.correct) {
          socket.emit(SOCKET_EVENTS.GUESS_INCORRECT, {
            roomId: parsed.data.roomId,
            roundId: parsed.data.roundId,
            message: result.alreadyGuessed
              ? 'You already guessed correctly this round!'
              : 'Not quite — keep guessing!',
          });
        }

        ack?.({ ok: true, data: result });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on(SOCKET_EVENTS.GAME_NEXT_ROUND, async (rawPayload, ack) => {
      const parsed = socketNextRoundSchema.safeParse(rawPayload);
      if (!parsed.success) {
        sendValidationError(ack, 'Invalid roomId');
        return;
      }
      try {
        await manager.advanceRound(parsed.data.roomId, socket.data.player.userId, socket.id);
        ack?.({ ok: true, data: { advanced: true } });
      } catch (error) {
        ack?.(toErrorAck(error));
      }
    });

    socket.on('disconnect', () => {
      if (socket.data.activeRoomId) {
        const roomId = socket.data.activeRoomId;
        manager
          .handleDisconnect(roomId, socket.data.player.userId, socket.id)
          .catch((error: unknown) => {
            console.error(`[socket] handleDisconnect failed for room ${roomId}:`, error);
          });
      }
    });
  });

  return io;
}

