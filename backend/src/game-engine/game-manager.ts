import crypto from 'node:crypto';
import type { GameMode, GameRoomStatus, PrismaClient, RoundStatus } from '@prisma/client';
import { prisma as defaultPrisma } from '../config/prisma.js';
import {
  DEFAULT_GAME_CONFIG,
  generateRoomCode,
  generateWordHint,
  normalizeGuess,
  resolveGameConfig,
  type GameConfig,
} from './config.js';
import { ScoringService } from './scoring.service.js';
import type {
  DrawStrokePayload,
  GameEndedEvent,
  JoinRoomAckData,
  LeaderboardEntry,
  PlayerSnapshot,
  RoomPublicState,
  RoundEndedEvent,
  RoundEndReason,
  RoundPublicSnapshot,
  RoundScoreSummary,
} from './types.js';
import { WordBankService, type WordChoice } from './word-bank.service.js';
import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  notFound,
} from '../utils/errors.js';

export interface PlayerIdentity {
  userId: string;
  companyId: string;
  membershipId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
}

interface InternalPlayer extends PlayerSnapshot {
  socketId: string | null;
  disconnectTimer: NodeJS.Timeout | null;
  guessTimestamps: number[];
  strokeTimestamps: number[];
  roundPoints: number;
}

interface InternalRound {
  roundId: string;
  roundNumber: number;
  drawerUserId: string;
  status: RoundStatus;
  wordChoices: WordChoice[];
  secretWordId: string | null;
  secretWord: string | null;
  wordHint: string | null;
  drawDurationSeconds: number;
  startedAtMs: number | null;
  endsAtMs: number | null;
  selectionEndsAtMs: number | null;
  completedAtMs: number | null;
  correctGuesserIds: Set<string>;
  strokes: DrawStrokePayload[];
  roundScores: Map<string, RoundScoreSummary>;
  selectionTimer: NodeJS.Timeout | null;
  tickInterval: NodeJS.Timeout | null;
  endTimer: NodeJS.Timeout | null;
  ended: boolean;
}

interface ActiveRoom {
  roomId: string;
  companyId: string;
  gameId: string;
  tournamentId: string | null;
  gameEventId: string | null;
  code: string;
  name: string;
  mode: GameMode;
  status: GameRoomStatus;
  hostUserId: string;
  config: GameConfig;
  players: Map<string, InternalPlayer>;
  usedWordIds: Set<string>;
  drawOrder: string[];
  currentRoundNumber: number;
  totalRounds: number;
  currentRound: InternalRound | null;
  completedRounds: number;
  transitionTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
  createdAt: Date;
  startedAt: Date | null;
  endedAt: Date | null;
}

export interface GameManagerCallbacks {
  onRoomState?: (roomId: string, state: RoomPublicState) => void;
  onPlayerJoined?: (roomId: string, player: PlayerSnapshot, playerCount: number) => void;
  onPlayerLeft?: (
    roomId: string,
    userId: string,
    displayName: string,
    reason: 'left' | 'disconnected',
    playerCount: number,
  ) => void;
  onGameStarted?: (
    roomId: string,
    totalRounds: number,
    drawOrder: string[],
    state: RoomPublicState,
  ) => void;
  onRoundStarted?: (
    roomId: string,
    round: RoundPublicSnapshot,
    drawerSocketId: string | null,
    drawerWordOptions: string[] | undefined,
    drawerSecretWord: string | undefined,
  ) => void;
  onRoundTimer?: (
    roomId: string,
    roundId: string,
    remainingSeconds: number,
    endsAt: string,
    phase: 'SELECTING_WORD' | 'DRAWING',
  ) => void;
  onDrawCleared?: (roomId: string, roundId: string, clearedByUserId: string) => void;
  onGuessCorrect?: (payload: {
    roomId: string;
    roundId: string;
    userId: string;
    displayName: string;
    pointsAwarded: number;
    secondsRemaining: number;
    totalScore: number;
    correctGuesserCount: number;
  }) => void;
  onRoundEnded?: (event: RoundEndedEvent) => void;
  onLeaderboardUpdated?: (roomId: string, leaderboard: LeaderboardEntry[]) => void;
  onGameEnded?: (event: GameEndedEvent) => void;
  onTournamentGameCompleted?: (payload: {
    companyId: string;
    tournamentId: string;
    roomId: string;
    leaderboard: LeaderboardEntry[];
  }) => Promise<void> | void;
}

export class GameManager {
  private readonly roomsById = new Map<string, ActiveRoom>();
  private readonly roomIdByCode = new Map<string, string>();
  private readonly scoring: ScoringService;
  private readonly wordBank: WordBankService;
  private callbacks: GameManagerCallbacks = {};
  private readonly configOverrides: Partial<GameConfig>;

  constructor(
    private readonly db: PrismaClient = defaultPrisma,
    options?: {
      callbacks?: GameManagerCallbacks;
      configOverrides?: Partial<GameConfig>;
      scoring?: ScoringService;
      wordBank?: WordBankService;
    },
  ) {
    this.callbacks = options?.callbacks ?? {};
    this.configOverrides = options?.configOverrides ?? {};
    this.scoring = options?.scoring ?? new ScoringService(db);
    this.wordBank = options?.wordBank ?? new WordBankService(db);
  }

  public setCallbacks(callbacks: GameManagerCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  private runBackgroundTask(room: ActiveRoom, label: string, fn: () => Promise<void>): void {
    fn().catch((error: unknown) => {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code?: unknown }).code)
          : undefined;
      if (code === 'P2025') {
        // Record was deleted externally — evict the in-memory room & stop timers cleanly.
        this.clearRoomTimers(room);
        this.roomIdByCode.delete(room.code);
        this.roomsById.delete(room.roomId);
      }
      console.error(`[game-manager] ${label} failed for room ${room.roomId}:`, error);
    });
  }

  private async getDoodleClashGame() {
    const game = await this.db.game.findUnique({
      where: { slug: 'doodle-clash' },
    });
    if (!game || !game.isActive) {
      throw new AppError(
        503,
        'GAME_UNAVAILABLE',
        'Doodle Clash game catalog entry is missing. Run the database seed script first.',
      );
    }
    return game;
  }

  private clearRoundTimers(round: InternalRound | null): void {
    if (!round) return;
    if (round.selectionTimer) {
      clearTimeout(round.selectionTimer);
      round.selectionTimer = null;
    }
    if (round.tickInterval) {
      clearInterval(round.tickInterval);
      round.tickInterval = null;
    }
    if (round.endTimer) {
      clearTimeout(round.endTimer);
      round.endTimer = null;
    }
  }

  private clearRoomTimers(room: ActiveRoom): void {
    this.clearRoundTimers(room.currentRound);
    if (room.transitionTimer) {
      clearTimeout(room.transitionTimer);
      room.transitionTimer = null;
    }
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }
    for (const player of room.players.values()) {
      if (player.disconnectTimer) {
        clearTimeout(player.disconnectTimer);
        player.disconnectTimer = null;
      }
    }
  }

  private toPlayerSnapshot(p: InternalPlayer, drawerUserId: string | null): PlayerSnapshot {
    return {
      userId: p.userId,
      membershipId: p.membershipId,
      displayName: p.displayName,
      avatarColor: p.avatarColor,
      avatarUrl: p.avatarUrl,
      status: p.status,
      isHost: p.isHost,
      isReady: p.isReady,
      isDrawing: drawerUserId === p.userId,
      hasDrawn: p.hasDrawn,
      hasGuessedCorrectly: p.hasGuessedCorrectly,
      totalScore: p.totalScore,
      correctGuesses: p.correctGuesses,
      drawOrder: p.drawOrder,
    };
  }

  private toRoundPublicSnapshot(room: ActiveRoom): RoundPublicSnapshot | null {
    const round = room.currentRound;
    if (!round) return null;
    const drawer = room.players.get(round.drawerUserId);
    const now = Date.now();
    const endsAtMs = round.status === 'DRAWING' ? round.endsAtMs : null;
    const remainingMs = endsAtMs ? Math.max(0, endsAtMs - now) : 0;

    return {
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      totalRounds: room.totalRounds,
      drawerUserId: round.drawerUserId,
      drawerName: drawer?.displayName ?? 'Player',
      status: round.status,
      // Secret word is NEVER included in public round snapshot.
      wordHint: round.status === 'DRAWING' ? round.wordHint : null,
      startedAt: round.startedAtMs ? new Date(round.startedAtMs).toISOString() : null,
      endsAt: endsAtMs ? new Date(endsAtMs).toISOString() : null,
      remainingMs,
      drawDurationSeconds: round.drawDurationSeconds,
      correctGuesserCount: round.correctGuesserIds.size,
      selectionEndsAt:
        round.status === 'SELECTING_WORD' && round.selectionEndsAtMs
          ? new Date(round.selectionEndsAtMs).toISOString()
          : null,
    };
  }

  public getPublicRoomState(room: ActiveRoom): RoomPublicState {
    const activeDrawerId =
      room.currentRound && room.currentRound.status !== 'COMPLETED'
        ? room.currentRound.drawerUserId
        : null;

    const visiblePlayers = Array.from(room.players.values())
      .filter((p) => p.status !== 'LEFT')
      .map((p) => this.toPlayerSnapshot(p, activeDrawerId));

    const leaderboard = this.scoring.buildLeaderboard(visiblePlayers);

    return {
      roomId: room.roomId,
      companyId: room.companyId,
      code: room.code,
      name: room.name,
      mode: room.mode,
      status: room.status,
      hostUserId: room.hostUserId,
      minPlayers: room.config.minPlayers,
      maxPlayers: room.config.maxPlayers,
      roundDurationSeconds: room.config.roundDurationSeconds,
      currentRoundNumber: room.currentRoundNumber,
      totalRounds: room.totalRounds,
      players: visiblePlayers,
      leaderboard,
      currentRound: this.toRoundPublicSnapshot(room),
      serverTime: new Date().toISOString(),
    };
  }

  private getRoomOrThrow(roomId: string): ActiveRoom {
    const room = this.roomsById.get(roomId);
    if (!room) {
      throw notFound('Game room not found or has ended', 'ROOM_NOT_FOUND');
    }
    return room;
  }

  private assertPlayerActiveSocket(room: ActiveRoom, userId: string, socketId: string): InternalPlayer {
    const player = room.players.get(userId);
    if (!player || player.status === 'LEFT') {
      throw forbidden('You are not a participant in this room', 'NOT_PARTICIPANT');
    }
    if (player.socketId !== socketId) {
      throw forbidden('Stale socket connection. Please use your active session.', 'STALE_SOCKET');
    }
    return player;
  }

  private getActiveParticipantCount(room: ActiveRoom): number {
    let count = 0;
    for (const p of room.players.values()) {
      if (p.status !== 'LEFT') count++;
    }
    return count;
  }

  public async createRoom(
    host: PlayerIdentity,
    input: {
      name: string;
      maxPlayers?: number;
      roundDurationSeconds?: number;
      mode?: GameMode;
      tournamentId?: string | null;
      gameEventId?: string | null;
    },
  ): Promise<RoomPublicState> {
    const game = await this.getDoodleClashGame();
    const baseConfig = resolveGameConfig(game, this.configOverrides);
    const maxPlayers = Math.min(
      DEFAULT_GAME_CONFIG.maxPlayers,
      Math.max(baseConfig.minPlayers, input.maxPlayers ?? baseConfig.maxPlayers),
    );
    const roundDurationSeconds = Math.min(
      120,
      Math.max(30, input.roundDurationSeconds ?? baseConfig.roundDurationSeconds),
    );
    const config: GameConfig = {
      ...baseConfig,
      maxPlayers,
      roundDurationSeconds,
    };

    let code = generateRoomCode(6);
    for (let attempt = 0; attempt < 10; attempt++) {
      const takenInMemory = this.roomIdByCode.has(code);
      const takenInDb = takenInMemory
        ? true
        : Boolean(
            await this.db.gameRoom.findUnique({
              where: { code },
              select: { id: true },
            }),
          );
      if (!takenInDb) break;
      code = generateRoomCode(6);
    }

    const dbRoom = await this.db.$transaction(async (tx) => {
      const room = await tx.gameRoom.create({
        data: {
          companyId: host.companyId,
          gameId: game.id,
          tournamentId: input.tournamentId ?? null,
          gameEventId: input.gameEventId ?? null,
          code,
          name: input.name,
          mode: input.mode ?? 'INSTANT',
          status: 'WAITING',
          hostUserId: host.userId,
          minPlayers: config.minPlayers,
          maxPlayers: config.maxPlayers,
          roundDurationSeconds: config.roundDurationSeconds,
          currentRoundNumber: 0,
          totalRounds: 0,
          settings: {
            baseGuessScore: config.baseGuessScore,
            timeBonusPerSecond: config.timeBonusPerSecond,
            drawerRewardPerCorrectGuess: config.drawerRewardPerCorrectGuess,
          },
        },
      });

      await tx.gameParticipant.create({
        data: {
          companyId: host.companyId,
          roomId: room.id,
          userId: host.userId,
          membershipId: host.membershipId,
          status: 'JOINED',
        },
      });

      return room;
    });

    const hostPlayer: InternalPlayer = {
      userId: host.userId,
      membershipId: host.membershipId,
      displayName: host.displayName,
      avatarColor: host.avatarColor,
      avatarUrl: host.avatarUrl,
      status: 'JOINED',
      isHost: true,
      isReady: true,
      isDrawing: false,
      hasDrawn: false,
      hasGuessedCorrectly: false,
      totalScore: 0,
      correctGuesses: 0,
      drawOrder: null,
      socketId: null,
      disconnectTimer: null,
      guessTimestamps: [],
      strokeTimestamps: [],
      roundPoints: 0,
    };

    const activeRoom: ActiveRoom = {
      roomId: dbRoom.id,
      companyId: dbRoom.companyId,
      gameId: dbRoom.gameId,
      tournamentId: dbRoom.tournamentId ?? null,
      gameEventId: dbRoom.gameEventId ?? null,
      code: dbRoom.code,
      name: dbRoom.name,
      mode: dbRoom.mode,
      status: dbRoom.status,
      hostUserId: dbRoom.hostUserId,
      config,
      players: new Map([[host.userId, hostPlayer]]),
      usedWordIds: new Set(),
      drawOrder: [],
      currentRoundNumber: 0,
      totalRounds: 0,
      currentRound: null,
      completedRounds: 0,
      transitionTimer: null,
      cleanupTimer: null,
      createdAt: dbRoom.createdAt,
      startedAt: null,
      endedAt: null,
    };

    this.roomsById.set(activeRoom.roomId, activeRoom);
    this.roomIdByCode.set(activeRoom.code, activeRoom.roomId);

    return this.getPublicRoomState(activeRoom);
  }

  public async listCompanyRooms(companyId: string): Promise<RoomPublicState[]> {
    const rooms: RoomPublicState[] = [];
    for (const room of this.roomsById.values()) {
      if (room.companyId === companyId && room.status !== 'CANCELLED') {
        rooms.push(this.getPublicRoomState(room));
      }
    }
    return rooms.sort((a, b) => b.serverTime.localeCompare(a.serverTime));
  }

  public getRoomForCompany(companyId: string, identifier: { roomId?: string; roomCode?: string }): RoomPublicState {
    const roomId = identifier.roomId
      ? identifier.roomId
      : identifier.roomCode
        ? this.roomIdByCode.get(identifier.roomCode.toUpperCase())
        : undefined;

    if (!roomId) {
      throw notFound('Game room not found in your company workspace', 'ROOM_NOT_FOUND');
    }

    const room = this.roomsById.get(roomId);
    // Strict tenant isolation: always return 404 for rooms belonging to another company.
    if (!room || room.companyId !== companyId) {
      throw notFound('Game room not found in your company workspace', 'ROOM_NOT_FOUND');
    }

    return this.getPublicRoomState(room);
  }

  public async hydrateRoomIfNeeded(roomId: string, companyId: string): Promise<ActiveRoom> {
    const cached = this.roomsById.get(roomId);
    if (cached) {
      if (cached.companyId !== companyId) {
        throw notFound('Game room not found in your company workspace', 'ROOM_NOT_FOUND');
      }
      return cached;
    }

    const dbRoom = await this.db.gameRoom.findFirst({
      where: { id: roomId, companyId },
      include: {
        game: true,
        participants: {
          include: {
            user: {
              select: {
                id: true,
                displayName: true,
                avatarColor: true,
                avatarUrl: true,
              },
            },
          },
        },
      },
    });

    if (!dbRoom) {
      throw notFound('Game room not found in your company workspace', 'ROOM_NOT_FOUND');
    }

    const config = resolveGameConfig(
      {
        ...dbRoom.game,
        minPlayers: dbRoom.minPlayers,
        maxPlayers: dbRoom.maxPlayers,
        roundDurationSeconds: dbRoom.roundDurationSeconds,
      },
      this.configOverrides,
    );

    const players = new Map<string, InternalPlayer>();
    for (const part of dbRoom.participants) {
      players.set(part.userId, {
        userId: part.userId,
        membershipId: part.membershipId,
        displayName: part.user.displayName,
        avatarColor: part.user.avatarColor,
        avatarUrl: part.user.avatarUrl,
        status: part.status,
        isHost: part.userId === dbRoom.hostUserId,
        isReady: part.userId === dbRoom.hostUserId,
        isDrawing: false,
        hasDrawn: part.hasDrawn,
        hasGuessedCorrectly: false,
        totalScore: part.totalScore,
        correctGuesses: part.correctGuesses,
        drawOrder: part.drawOrder,
        socketId: null,
        disconnectTimer: null,
        guessTimestamps: [],
        strokeTimestamps: [],
        roundPoints: 0,
      });
    }

    const activeRoom: ActiveRoom = {
      roomId: dbRoom.id,
      companyId: dbRoom.companyId,
      gameId: dbRoom.gameId,
      tournamentId: dbRoom.tournamentId ?? null,
      gameEventId: dbRoom.gameEventId ?? null,
      code: dbRoom.code,
      name: dbRoom.name,
      mode: dbRoom.mode,
      status: dbRoom.status,
      hostUserId: dbRoom.hostUserId,
      config,
      players,
      usedWordIds: new Set(),
      drawOrder: [],
      currentRoundNumber: dbRoom.currentRoundNumber,
      totalRounds: dbRoom.totalRounds,
      currentRound: null,
      completedRounds: 0,
      transitionTimer: null,
      cleanupTimer: null,
      createdAt: dbRoom.createdAt,
      startedAt: dbRoom.startedAt,
      endedAt: dbRoom.endedAt,
    };

    this.roomsById.set(activeRoom.roomId, activeRoom);
    this.roomIdByCode.set(activeRoom.code, activeRoom.roomId);
    return activeRoom;
  }

  public async joinRoom(
    player: PlayerIdentity,
    target: { roomId?: string; roomCode?: string },
    socketId: string | null,
    options?: { allowReconnectOnly?: boolean },
  ): Promise<{ ack: JoinRoomAckData; isReconnect: boolean; replacedSocketId: string | null }> {
    let roomId = target.roomId;
    if (!roomId && target.roomCode) {
      const normalizedCode = target.roomCode.toUpperCase();
      roomId = this.roomIdByCode.get(normalizedCode);
      if (!roomId) {
        const dbRoom = await this.db.gameRoom.findUnique({
          where: { code: normalizedCode },
          select: { id: true, companyId: true },
        });
        if (!dbRoom || dbRoom.companyId !== player.companyId) {
          throw notFound('Game room not found in your company workspace', 'ROOM_NOT_FOUND');
        }
        roomId = dbRoom.id;
      }
    }

    if (!roomId) {
      throw badRequest('Provide a valid room ID or room code');
    }

    const room = await this.hydrateRoomIfNeeded(roomId, player.companyId);

    const existing = room.players.get(player.userId);
    if (existing && existing.status !== 'LEFT') {
      // Prevent duplicate fresh joining via REST if already active inside room without socket reconnect.
      if (socketId === null) {
        return {
          ack: { room: this.getPublicRoomState(room), strokes: [] },
          isReconnect: true,
          replacedSocketId: null,
        };
      }

      const replacedSocketId =
        existing.socketId && existing.socketId !== socketId ? existing.socketId : null;

      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = null;
      }

      existing.socketId = socketId;
      existing.status = room.status === 'WAITING' ? 'JOINED' : 'ACTIVE';

      await this.db.gameParticipant.updateMany({
        where: { roomId: room.roomId, userId: player.userId },
        data: { status: existing.status, lastSeenAt: new Date() },
      });

      const isDrawer =
        room.currentRound !== null &&
        room.currentRound.drawerUserId === player.userId &&
        room.currentRound.status !== 'COMPLETED';

      const state = this.getPublicRoomState(room);
      this.callbacks.onRoomState?.(room.roomId, state);

      return {
        ack: {
          room: state,
          strokes: room.currentRound ? [...room.currentRound.strokes] : [],
          ...(isDrawer && room.currentRound?.status === 'SELECTING_WORD'
            ? { drawerWordOptions: room.currentRound.wordChoices.map((w) => w.word) }
            : {}),
          ...(isDrawer && room.currentRound?.status === 'DRAWING' && room.currentRound.secretWord
            ? { drawerSecretWord: room.currentRound.secretWord }
            : {}),
        },
        isReconnect: true,
        replacedSocketId,
      };
    }

    // New participant checks
    if (room.status !== 'WAITING' || options?.allowReconnectOnly) {
      throw conflict(
        'This game has already started and cannot accept new players',
        undefined,
        'GAME_ALREADY_STARTED',
      );
    }

    if (this.getActiveParticipantCount(room) >= room.config.maxPlayers) {
      throw conflict(
        `Room is full (maximum ${room.config.maxPlayers} players)`,
        undefined,
        'ROOM_FULL',
      );
    }

    await this.db.gameParticipant.create({
      data: {
        companyId: room.companyId,
        roomId: room.roomId,
        userId: player.userId,
        membershipId: player.membershipId,
        status: 'JOINED',
      },
    });

    const internalPlayer: InternalPlayer = {
      userId: player.userId,
      membershipId: player.membershipId,
      displayName: player.displayName,
      avatarColor: player.avatarColor,
      avatarUrl: player.avatarUrl,
      status: 'JOINED',
      isHost: false,
      isReady: false,
      isDrawing: false,
      hasDrawn: false,
      hasGuessedCorrectly: false,
      totalScore: 0,
      correctGuesses: 0,
      drawOrder: null,
      socketId,
      disconnectTimer: null,
      guessTimestamps: [],
      strokeTimestamps: [],
      roundPoints: 0,
    };

    room.players.set(player.userId, internalPlayer);
    const state = this.getPublicRoomState(room);
    const activeDrawerId = room.currentRound?.drawerUserId ?? null;
    const playerSnapshot = this.toPlayerSnapshot(internalPlayer, activeDrawerId);
    const count = this.getActiveParticipantCount(room);

    this.callbacks.onPlayerJoined?.(room.roomId, playerSnapshot, count);
    this.callbacks.onRoomState?.(room.roomId, state);

    return {
      ack: {
        room: state,
        strokes: [],
      },
      isReconnect: false,
      replacedSocketId: null,
    };
  }

  public async setReady(
    roomId: string,
    userId: string,
    socketId: string,
    ready: boolean,
  ): Promise<void> {
    const room = this.getRoomOrThrow(roomId);
    const player = this.assertPlayerActiveSocket(room, userId, socketId);
    if (room.status !== 'WAITING') {
      throw conflict('Ready status can only be changed in the lobby', undefined, 'GAME_IN_PROGRESS');
    }
    player.isReady = ready;
    this.callbacks.onRoomState?.(room.roomId, this.getPublicRoomState(room));
  }

  public async leaveRoom(roomId: string, userId: string, socketId: string): Promise<void> {
    const room = this.getRoomOrThrow(roomId);
    const player = this.assertPlayerActiveSocket(room, userId, socketId);

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
      player.disconnectTimer = null;
    }

    player.socketId = null;
    player.status = 'LEFT';

    await this.db.gameParticipant.updateMany({
      where: { roomId: room.roomId, userId },
      data: { status: 'LEFT', leftAt: new Date() },
    });

    if (room.hostUserId === userId) {
      const nextHost = Array.from(room.players.values()).find((p) => p.status !== 'LEFT');
      if (nextHost) {
        room.hostUserId = nextHost.userId;
        nextHost.isHost = true;
        player.isHost = false;
      }
    }

    const remainingCount = this.getActiveParticipantCount(room);
    this.callbacks.onPlayerLeft?.(room.roomId, userId, player.displayName, 'left', remainingCount);

    if (
      room.currentRound &&
      room.currentRound.drawerUserId === userId &&
      room.currentRound.status !== 'COMPLETED'
    ) {
      await this.endRound(room.roomId, 'DRAWER_LEFT');
      return;
    }

    if (room.status === 'IN_PROGRESS' && room.currentRound?.status === 'DRAWING') {
      await this.checkAllGuessed(room);
    }

    if (remainingCount === 0 && room.status === 'WAITING') {
      this.clearRoomTimers(room);
      this.roomIdByCode.delete(room.code);
      this.roomsById.delete(room.roomId);
      await this.db.gameRoom.update({
        where: { id: room.roomId },
        data: { status: 'CANCELLED', endedAt: new Date() },
      });
      return;
    }

    this.callbacks.onRoomState?.(room.roomId, this.getPublicRoomState(room));
  }

  public async handleDisconnect(roomId: string, userId: string, socketId: string): Promise<void> {
    const room = this.roomsById.get(roomId);
    if (!room) return;
    const player = room.players.get(userId);
    if (!player || player.socketId !== socketId || player.status === 'LEFT') {
      // Stale socket disconnecting after reconnect — ignore cleanly!
      return;
    }

    player.socketId = null;
    player.status = 'DISCONNECTED';

    await this.db.gameParticipant.updateMany({
      where: { roomId: room.roomId, userId },
      data: { status: 'DISCONNECTED', lastSeenAt: new Date() },
    });

    const count = this.getActiveParticipantCount(room);
    this.callbacks.onPlayerLeft?.(room.roomId, userId, player.displayName, 'disconnected', count);
    this.callbacks.onRoomState?.(room.roomId, this.getPublicRoomState(room));

    const isCurrentDrawer =
      room.currentRound !== null &&
      room.currentRound.drawerUserId === userId &&
      room.currentRound.status !== 'COMPLETED';

    const graceMs =
      (isCurrentDrawer
        ? room.config.drawerDisconnectGraceSeconds
        : room.config.disconnectGraceSeconds) * 1000;

    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = setTimeout(() => {
      player.disconnectTimer = null;
      if (player.status !== 'DISCONNECTED') return;

      if (
        room.currentRound &&
        room.currentRound.drawerUserId === userId &&
        room.currentRound.status !== 'COMPLETED'
      ) {
        this.runBackgroundTask(room, 'disconnect-end-round', () =>
          this.endRound(room.roomId, 'DRAWER_DISCONNECTED'),
        );
      } else if (room.status === 'IN_PROGRESS' && room.currentRound?.status === 'DRAWING') {
        this.runBackgroundTask(room, 'disconnect-check-all-guessed', () =>
          this.checkAllGuessed(room),
        );
      }
    }, graceMs);
  }

  public async startGame(roomId: string, userId: string, socketId: string): Promise<void> {
    const room = this.getRoomOrThrow(roomId);
    this.assertPlayerActiveSocket(room, userId, socketId);

    if (room.hostUserId !== userId) {
      throw forbidden('Only the room host can start the game', 'HOST_ONLY');
    }

    if (room.status !== 'WAITING') {
      throw conflict('This game has already been started', undefined, 'GAME_ALREADY_STARTED');
    }

    // Only actually connected players may start the game.
    // Remove anyone who registered via REST or disconnected in the lobby so
    // they are not shown in-game and never stall the game with a 60s drawer timer.
    const connectedPlayers: InternalPlayer[] = [];
    const absentPlayers: InternalPlayer[] = [];
    for (const p of room.players.values()) {
      if (p.status === 'LEFT') continue;
      if (p.socketId && p.status !== 'DISCONNECTED') {
        connectedPlayers.push(p);
      } else {
        absentPlayers.push(p);
      }
    }

    if (connectedPlayers.length < room.config.minPlayers) {
      throw badRequest(
        `At least ${room.config.minPlayers} connected players are required to start`,
        undefined,
        'NOT_ENOUGH_PLAYERS',
      );
    }
    if (connectedPlayers.length > room.config.maxPlayers) {
      throw badRequest(
        `Maximum ${room.config.maxPlayers} players allowed`,
        undefined,
        'TOO_MANY_PLAYERS',
      );
    }

    const now = new Date();
    for (const absent of absentPlayers) {
      if (absent.disconnectTimer) {
        clearTimeout(absent.disconnectTimer);
        absent.disconnectTimer = null;
      }
      absent.socketId = null;
      absent.status = 'LEFT';
    }

    // CSPRNG Fisher-Yates shuffle ensures every connected player draws once before repeating.
    const drawOrder = connectedPlayers.map((p) => p.userId);
    for (let i = drawOrder.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [drawOrder[i], drawOrder[j]] = [drawOrder[j]!, drawOrder[i]!];
    }

    room.status = 'IN_PROGRESS';
    room.drawOrder = drawOrder;
    room.totalRounds = drawOrder.length;
    room.currentRoundNumber = 0;
    room.completedRounds = 0;
    room.startedAt = now;

    drawOrder.forEach((pid, index) => {
      const p = room.players.get(pid);
      if (p) {
        p.drawOrder = index + 1;
        p.hasDrawn = false;
        p.status = 'ACTIVE';
      }
    });

    await this.db.$transaction(async (tx) => {
      await tx.gameRoom.update({
        where: { id: room.roomId },
        data: {
          status: 'IN_PROGRESS',
          totalRounds: room.totalRounds,
          startedAt: now,
        },
      });

      for (const absent of absentPlayers) {
        await tx.gameParticipant.update({
          where: {
            roomId_userId: {
              roomId: room.roomId,
              userId: absent.userId,
            },
          },
          data: {
            status: 'LEFT',
            leftAt: now,
          },
        });
      }

      for (let i = 0; i < drawOrder.length; i++) {
        await tx.gameParticipant.update({
          where: {
            roomId_userId: {
              roomId: room.roomId,
              userId: drawOrder[i]!,
            },
          },
          data: {
            status: 'ACTIVE',
            drawOrder: i + 1,
            hasDrawn: false,
          },
        });
      }
    });

    const state = this.getPublicRoomState(room);
    this.callbacks.onGameStarted?.(room.roomId, room.totalRounds, drawOrder, state);

    await this.startNextRound(room);
  }

  private async startNextRound(room: ActiveRoom): Promise<void> {
    if (room.transitionTimer) {
      clearTimeout(room.transitionTimer);
      room.transitionTimer = null;
    }
    this.clearRoundTimers(room.currentRound);

    // Find next eligible CONNECTED drawer who has not drawn yet.
    // Skip disconnected/left players so the room never stalls waiting 60s for an absent player.
    let nextDrawerId: string | undefined;
    for (const candidateId of room.drawOrder) {
      const p = room.players.get(candidateId);
      if (p && !p.hasDrawn && p.status !== 'LEFT' && p.status !== 'DISCONNECTED' && p.socketId) {
        nextDrawerId = candidateId;
        break;
      }
    }

    if (!nextDrawerId) {
      await this.endGame(room);
      return;
    }

    const drawer = room.players.get(nextDrawerId)!;
    const roundNumber = room.currentRoundNumber + 1;
    room.currentRoundNumber = roundNumber;
    room.status = 'IN_PROGRESS';

    // Reset per-round flags
    for (const p of room.players.values()) {
      p.hasGuessedCorrectly = false;
      p.roundPoints = 0;
    }

    const wordChoices = await this.wordBank.pickWordChoices(
      room.gameId,
      room.config.wordChoicesCount,
      room.usedWordIds,
    );

    const dbRound = await this.db.$transaction(async (tx) => {
      const round = await tx.gameRound.create({
        data: {
          companyId: room.companyId,
          roomId: room.roomId,
          roundNumber,
          drawerUserId: drawer.userId,
          status: 'SELECTING_WORD',
          wordOptions: wordChoices.map((w) => w.word),
          drawDurationSeconds: room.config.roundDurationSeconds,
        },
      });

      await tx.gameRoom.update({
        where: { id: room.roomId },
        data: { status: 'IN_PROGRESS', currentRoundNumber: roundNumber },
      });

      return round;
    });

    drawer.hasDrawn = true;
    await this.db.gameParticipant.update({
      where: {
        roomId_userId: {
          roomId: room.roomId,
          userId: drawer.userId,
        },
      },
      data: { hasDrawn: true },
    });

    const selectionEndsAtMs = Date.now() + room.config.wordSelectionTimeoutSeconds * 1000;

    const internalRound: InternalRound = {
      roundId: dbRound.id,
      roundNumber,
      drawerUserId: drawer.userId,
      status: 'SELECTING_WORD',
      wordChoices,
      secretWordId: null,
      secretWord: null,
      wordHint: null,
      drawDurationSeconds: room.config.roundDurationSeconds,
      startedAtMs: null,
      endsAtMs: null,
      selectionEndsAtMs,
      completedAtMs: null,
      correctGuesserIds: new Set(),
      strokes: [],
      roundScores: new Map(),
      selectionTimer: null,
      tickInterval: null,
      endTimer: null,
      ended: false,
    };

    room.currentRound = internalRound;

    // Auto-select first word if drawer does not pick in time
    internalRound.selectionTimer = setTimeout(() => {
      if (internalRound.status !== 'SELECTING_WORD' || internalRound.ended) return;
      const fallbackWord = internalRound.wordChoices[0];
      if (fallbackWord) {
        this.runBackgroundTask(room, 'auto-select-word', () =>
          this.beginDrawingPhase(room, internalRound, fallbackWord),
        );
      }
    }, room.config.wordSelectionTimeoutSeconds * 1000);

    const publicRound = this.toRoundPublicSnapshot(room)!;
    this.callbacks.onRoundStarted?.(
      room.roomId,
      publicRound,
      drawer.socketId,
      wordChoices.map((w) => w.word),
      undefined,
    );
    this.callbacks.onRoomState?.(room.roomId, this.getPublicRoomState(room));
  }

  public async selectWord(
    roomId: string,
    userId: string,
    socketId: string,
    roundId: string,
    selectedWord: string,
  ): Promise<void> {
    const room = this.getRoomOrThrow(roomId);
    this.assertPlayerActiveSocket(room, userId, socketId);

    const round = room.currentRound;
    if (!round || round.roundId !== roundId) {
      throw conflict('Round is not active', undefined, 'ROUND_NOT_ACTIVE');
    }
    if (round.drawerUserId !== userId) {
      throw forbidden('Only the active drawer can choose the secret word', 'NOT_DRAWER');
    }
    if (round.status !== 'SELECTING_WORD') {
      throw conflict('Word has already been selected for this round', undefined, 'WORD_ALREADY_SELECTED');
    }

    const normalized = normalizeGuess(selectedWord);
    const matchedChoice = round.wordChoices.find((c) => normalizeGuess(c.word) === normalized);
    if (!matchedChoice) {
      throw badRequest('Selected word must be one of the offered choices', undefined, 'INVALID_WORD_CHOICE');
    }

    await this.beginDrawingPhase(room, round, matchedChoice);
  }

  private async beginDrawingPhase(
    room: ActiveRoom,
    round: InternalRound,
    choice: WordChoice,
  ): Promise<void> {
    if (round.status !== 'SELECTING_WORD' || round.ended) return;
    if (round.selectionTimer) {
      clearTimeout(round.selectionTimer);
      round.selectionTimer = null;
    }

    const startedAtMs = Date.now();
    const endsAtMs = startedAtMs + round.drawDurationSeconds * 1000;
    const hint = generateWordHint(choice.word);

    round.secretWordId = choice.id;
    round.secretWord = choice.word;
    round.wordHint = hint;
    round.startedAtMs = startedAtMs;
    round.endsAtMs = endsAtMs;
    round.selectionEndsAtMs = null;
    round.status = 'DRAWING';
    room.usedWordIds.add(choice.id);

    await this.db.gameRound.update({
      where: { id: round.roundId },
      data: {
        status: 'DRAWING',
        secretWordId: choice.id,
        secretWord: choice.word,
        wordHint: hint,
        startedAt: new Date(startedAtMs),
        endsAt: new Date(endsAtMs),
      },
    });

    const drawer = room.players.get(round.drawerUserId);
    const publicRound = this.toRoundPublicSnapshot(room)!;
    const endsAtIso = new Date(endsAtMs).toISOString();

    this.callbacks.onRoundStarted?.(
      room.roomId,
      publicRound,
      drawer?.socketId ?? null,
      undefined,
      choice.word,
    );
    this.callbacks.onRoomState?.(room.roomId, this.getPublicRoomState(room));

    // Periodic server-authoritative countdown ticks (clients derive smooth display from endsAt).
    round.tickInterval = setInterval(() => {
      if (round.ended || round.status !== 'DRAWING' || !round.endsAtMs) {
        if (round.tickInterval) clearInterval(round.tickInterval);
        return;
      }
      const remainingSeconds = Math.max(0, Math.ceil((round.endsAtMs - Date.now()) / 1000));
      this.callbacks.onRoundTimer?.(room.roomId, round.roundId, remainingSeconds, endsAtIso, 'DRAWING');
      if (remainingSeconds <= 0) {
        this.runBackgroundTask(room, 'tick-time-expired', () =>
          this.endRound(room.roomId, 'TIME_EXPIRED'),
        );
      }
    }, 1000);

    // Exact expiration timeout
    round.endTimer = setTimeout(() => {
      this.runBackgroundTask(room, 'timer-time-expired', () =>
        this.endRound(room.roomId, 'TIME_EXPIRED'),
      );
    }, round.drawDurationSeconds * 1000);
  }

  public submitStroke(
    roomId: string,
    userId: string,
    socketId: string,
    stroke: DrawStrokePayload,
  ): DrawStrokePayload {
    const room = this.getRoomOrThrow(roomId);
    const player = this.assertPlayerActiveSocket(room, userId, socketId);

    const round = room.currentRound;
    if (!round || round.roundId !== stroke.roundId || round.status !== 'DRAWING' || round.ended) {
      throw conflict('Drawing is not currently active for this round', undefined, 'ROUND_NOT_DRAWING');
    }
    if (round.drawerUserId !== userId) {
      throw forbidden('Only the active drawer can draw on the canvas', 'NOT_DRAWER');
    }
    if (round.endsAtMs && Date.now() > round.endsAtMs) {
      throw conflict('Drawing time has expired', undefined, 'ROUND_EXPIRED');
    }
    if (round.strokes.length >= room.config.maxStrokesPerRound) {
      throw badRequest('Maximum stroke limit reached for this round', undefined, 'STROKE_LIMIT');
    }

    const now = Date.now();
    player.strokeTimestamps = player.strokeTimestamps.filter((ts) => now - ts < 1000);
    if (player.strokeTimestamps.length >= room.config.maxStrokesPerSecond) {
      throw badRequest('Drawing rate limit exceeded', undefined, 'RATE_LIMITED');
    }
    player.strokeTimestamps.push(now);

    const sanitized: DrawStrokePayload = {
      roomId: room.roomId,
      roundId: round.roundId,
      strokeId: stroke.strokeId,
      start: { x: stroke.start.x, y: stroke.start.y },
      end: { x: stroke.end.x, y: stroke.end.y },
      color: stroke.action === 'eraser' ? '#FFFFFF' : stroke.color.toUpperCase(),
      width: stroke.width,
      action: stroke.action,
    };

    // Stored in memory ONLY for reconnection replay — never persisted per stroke to DB.
    round.strokes.push(sanitized);
    return sanitized;
  }

  public clearCanvas(roomId: string, userId: string, socketId: string, roundId: string): void {
    const room = this.getRoomOrThrow(roomId);
    this.assertPlayerActiveSocket(room, userId, socketId);

    const round = room.currentRound;
    if (!round || round.roundId !== roundId || round.status !== 'DRAWING' || round.ended) {
      throw conflict('Cannot clear canvas right now', undefined, 'ROUND_NOT_DRAWING');
    }
    if (round.drawerUserId !== userId) {
      throw forbidden('Only the active drawer can clear the canvas', 'NOT_DRAWER');
    }

    round.strokes = [];
    this.callbacks.onDrawCleared?.(room.roomId, round.roundId, userId);
  }

  public async submitGuess(
    roomId: string,
    userId: string,
    socketId: string,
    roundId: string,
    rawGuess: string,
  ): Promise<{ correct: boolean; pointsAwarded?: number; alreadyGuessed?: boolean }> {
    const room = this.getRoomOrThrow(roomId);
    const player = this.assertPlayerActiveSocket(room, userId, socketId);

    const round = room.currentRound;
    if (!round || round.roundId !== roundId || round.status !== 'DRAWING' || round.ended) {
      throw conflict('Guessing is closed for this round', undefined, 'ROUND_NOT_ACTIVE');
    }
    if (round.drawerUserId === userId) {
      throw forbidden('The active drawer cannot submit guesses', 'DRAWER_CANNOT_GUESS');
    }
    if (!round.secretWord || !round.endsAtMs || !round.startedAtMs) {
      throw conflict('Secret word is not yet active', undefined, 'ROUND_NOT_READY');
    }

    const now = Date.now();
    if (now > round.endsAtMs) {
      throw conflict('Time has expired! Late guesses are not accepted.', undefined, 'ROUND_EXPIRED');
    }

    if (round.correctGuesserIds.has(userId)) {
      return { correct: false, alreadyGuessed: true };
    }

    // Simple per-player guess rate limiter
    player.guessTimestamps = player.guessTimestamps.filter((ts) => now - ts < room.config.guessWindowMs);
    if (player.guessTimestamps.length >= room.config.maxGuessesPerWindow) {
      throw badRequest('You are guessing too fast. Please wait a moment.', undefined, 'RATE_LIMITED');
    }
    player.guessTimestamps.push(now);

    const normalizedSubmitted = normalizeGuess(rawGuess);
    const normalizedSecret = normalizeGuess(round.secretWord);

    if (normalizedSubmitted !== normalizedSecret) {
      return { correct: false };
    }

    // Server-authoritative time remaining & scoring
    const secondsRemaining = Math.max(0, Math.ceil((round.endsAtMs - now) / 1000));
    const guessTimeMs = Math.max(0, now - round.startedAtMs);
    const pointsAwarded = this.scoring.calculateCorrectGuessScore(secondsRemaining, room.config);

    // Reserve immediately in memory before awaiting DB transaction to prevent concurrent duplicates.
    round.correctGuesserIds.add(userId);

    const persisted = await this.scoring.persistCorrectGuess({
      companyId: room.companyId,
      roomId: room.roomId,
      roundId: round.roundId,
      userId,
      points: pointsAwarded,
      secondsRemaining,
      guessTimeMs,
    });

    if (!persisted) {
      return { correct: false, alreadyGuessed: true };
    }

    player.hasGuessedCorrectly = true;
    player.totalScore += pointsAwarded;
    player.correctGuesses += 1;
    player.roundPoints += pointsAwarded;

    round.roundScores.set(userId, {
      userId,
      displayName: player.displayName,
      role: 'GUESSER',
      pointsAwarded,
      totalScore: player.totalScore,
      secondsRemaining,
    });

    this.callbacks.onGuessCorrect?.({
      roomId: room.roomId,
      roundId: round.roundId,
      userId,
      displayName: player.displayName,
      pointsAwarded,
      secondsRemaining,
      totalScore: player.totalScore,
      correctGuesserCount: round.correctGuesserIds.size,
    });

    const state = this.getPublicRoomState(room);
    this.callbacks.onLeaderboardUpdated?.(room.roomId, state.leaderboard);
    this.callbacks.onRoomState?.(room.roomId, state);

    await this.checkAllGuessed(room);

    return { correct: true, pointsAwarded };
  }

  private async checkAllGuessed(room: ActiveRoom): Promise<void> {
    const round = room.currentRound;
    if (!round || round.ended || round.status !== 'DRAWING') return;

    const eligibleGuessers = Array.from(room.players.values()).filter(
      (p) => p.status !== 'LEFT' && p.status !== 'DISCONNECTED' && p.userId !== round.drawerUserId,
    );

    if (
      eligibleGuessers.length > 0 &&
      eligibleGuessers.every((p) => round.correctGuesserIds.has(p.userId))
    ) {
      await this.endRound(room.roomId, 'ALL_GUESSED');
    }
  }

  public async endRound(roomId: string, reason: RoundEndReason): Promise<void> {
    const room = this.roomsById.get(roomId);
    if (!room) return;
    const round = room.currentRound;
    if (!round || round.ended) return;

    round.ended = true;
    round.status = 'COMPLETED';
    round.completedAtMs = Date.now();
    this.clearRoundTimers(round);

    const secretWord = round.secretWord ?? round.wordChoices[0]?.word ?? '';
    const drawer = room.players.get(round.drawerUserId);
    const correctGuesserCount = round.correctGuesserIds.size;
    const drawerReward = this.scoring.calculateDrawerReward(correctGuesserCount, room.config);

    if (drawer && drawerReward > 0) {
      await this.scoring.persistDrawerReward({
        companyId: room.companyId,
        roomId: room.roomId,
        roundId: round.roundId,
        drawerUserId: drawer.userId,
        points: drawerReward,
      });
      drawer.totalScore += drawerReward;
      drawer.roundPoints = drawerReward;
      round.roundScores.set(drawer.userId, {
        userId: drawer.userId,
        displayName: drawer.displayName,
        role: 'DRAWER',
        pointsAwarded: drawerReward,
        totalScore: drawer.totalScore,
        secondsRemaining: null,
      });
    }

    await this.db.gameRound.update({
      where: { id: round.roundId },
      data: {
        status: 'COMPLETED',
        secretWord,
        correctGuesserCount,
        completedAt: new Date(round.completedAtMs),
      },
    });

    room.completedRounds += 1;

    const remainingDrawers = room.drawOrder.filter((uid) => {
      const p = room.players.get(uid);
      return p && !p.hasDrawn && p.status !== 'LEFT' && p.status !== 'DISCONNECTED' && p.socketId;
    });
    const isFinalRound = remainingDrawers.length === 0;

    room.status = isFinalRound ? 'ROUND_END' : 'ROUND_END';
    await this.db.gameRoom.update({
      where: { id: room.roomId },
      data: { status: 'ROUND_END' },
    });

    const state = this.getPublicRoomState(room);
    const nextRoundStartsAt = new Date(
      Date.now() + room.config.roundTransitionSeconds * 1000,
    ).toISOString();

    const endedEvent: RoundEndedEvent = {
      roomId: room.roomId,
      roundId: round.roundId,
      roundNumber: round.roundNumber,
      secretWord,
      reason,
      drawerUserId: round.drawerUserId,
      drawerReward,
      correctGuesserCount,
      roundScores: Array.from(round.roundScores.values()),
      leaderboard: state.leaderboard,
      nextRoundStartsAt: isFinalRound ? null : nextRoundStartsAt,
      isFinalRound,
    };

    this.callbacks.onRoundEnded?.(endedEvent);
    this.callbacks.onLeaderboardUpdated?.(room.roomId, state.leaderboard);
    this.callbacks.onRoomState?.(room.roomId, state);

    room.transitionTimer = setTimeout(() => {
      room.transitionTimer = null;
      if (isFinalRound) {
        this.runBackgroundTask(room, 'transition-end-game', () => this.endGame(room));
      } else {
        this.runBackgroundTask(room, 'transition-next-round', () => this.startNextRound(room));
      }
    }, room.config.roundTransitionSeconds * 1000);
  }

  public async advanceRound(roomId: string, userId: string, socketId: string): Promise<void> {
    const room = this.getRoomOrThrow(roomId);
    this.assertPlayerActiveSocket(room, userId, socketId);
    if (room.hostUserId !== userId) {
      throw forbidden('Only the host can manually advance the round', 'HOST_ONLY');
    }
    if (room.status !== 'ROUND_END') {
      throw conflict('Cannot advance while a round is actively in progress', undefined, 'ROUND_STILL_ACTIVE');
    }

    if (room.transitionTimer) {
      clearTimeout(room.transitionTimer);
      room.transitionTimer = null;
    }

    const remainingDrawers = room.drawOrder.filter((uid) => {
      const p = room.players.get(uid);
      return p && !p.hasDrawn && p.status !== 'LEFT' && p.status !== 'DISCONNECTED' && p.socketId;
    });
    if (remainingDrawers.length === 0) {
      await this.endGame(room);
    } else {
      await this.startNextRound(room);
    }
  }

  private async endGame(room: ActiveRoom): Promise<void> {
    if (room.status === 'COMPLETED') return;
    this.clearRoundTimers(room.currentRound);
    if (room.transitionTimer) {
      clearTimeout(room.transitionTimer);
      room.transitionTimer = null;
    }

    const endedAt = new Date();
    room.status = 'COMPLETED';
    room.endedAt = endedAt;

    await this.db.gameRoom.update({
      where: { id: room.roomId },
      data: {
        status: 'COMPLETED',
        endedAt,
      },
    });

    const state = this.getPublicRoomState(room);
    const topScore = state.leaderboard[0]?.totalScore ?? 0;
    const winners =
      state.leaderboard.length > 0
        ? state.leaderboard.filter((e) => e.totalScore === topScore)
        : [];

    this.callbacks.onGameEnded?.({
      roomId: room.roomId,
      code: room.code,
      leaderboard: state.leaderboard,
      winners,
      totalRoundsPlayed: room.completedRounds,
      endedAt: endedAt.toISOString(),
    });
    this.callbacks.onRoomState?.(room.roomId, state);

    if (room.tournamentId && this.callbacks.onTournamentGameCompleted) {
      await this.callbacks.onTournamentGameCompleted({
        companyId: room.companyId,
        tournamentId: room.tournamentId,
        roomId: room.roomId,
        leaderboard: state.leaderboard,
      });
    }

    // Schedule cleanup so finished rooms do not leak memory.
    room.cleanupTimer = setTimeout(() => {
      this.clearRoomTimers(room);
      this.roomIdByCode.delete(room.code);
      this.roomsById.delete(room.roomId);
    }, room.config.finishedRoomRetentionSeconds * 1000);
  }

  public shutdown(): void {
    for (const room of this.roomsById.values()) {
      this.clearRoomTimers(room);
    }
    this.roomsById.clear();
    this.roomIdByCode.clear();
  }
}

export const gameManager = new GameManager();

