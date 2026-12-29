import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import { generateRoomCode } from '../../game-engine/config.js';
import { LeaderboardService } from '../leaderboard/leaderboard.service.js';
import {
  AppError,
  badRequest,
  conflict,
  notFound,
} from '../../utils/errors.js';
import type {
  CreateScheduleInput,
  UpdateScheduleInput,
} from './game-events.schemas.js';

export interface ScheduledGameDTO {
  id: string;
  eventId: string | null;
  roomId: string | null;
  roomCode: string | null;
  title: string;
  description: string | null;
  scheduleType: string;
  recurrenceRule: string | null;
  timezone: string;
  startsAt: string;
  minPlayers: number;
  maxPlayers: number;
  registeredCount: number;
  isRegistered: boolean;
  status: 'UPCOMING' | 'OPEN' | 'EXPIRED' | 'CANCELLED';
  isActive: boolean;
  createdAt: string;
}

export interface GameHistoryItemDTO {
  roomId: string;
  code: string;
  name: string;
  mode: string;
  status: string;
  tournamentId: string | null;
  tournamentName: string | null;
  playerCount: number;
  totalRounds: number;
  winnerName: string | null;
  winnerScore: number;
  myScore: number | null;
  myRank: number | null;
  startedAt: string | null;
  endedAt: string | null;
}

export interface GameHistoryDetailDTO extends GameHistoryItemDTO {
  players: Array<{
    userId: string;
    displayName: string;
    avatarColor: string;
    totalScore: number;
    correctGuesses: number;
    rank: number;
  }>;
  rounds: Array<{
    roundNumber: number;
    drawerName: string;
    status: string;
    // Secret word exposed ONLY when round status === COMPLETED.
    secretWord: string | null;
    correctGuesserCount: number;
    completedAt: string | null;
  }>;
}

export class GameEventsService {
  private readonly leaderboardService: LeaderboardService;

  constructor(private readonly db: PrismaClient = defaultPrisma) {
    this.leaderboardService = new LeaderboardService(db);
  }

  private async getDoodleClashGameId(): Promise<string> {
    const game = await this.db.game.findUnique({
      where: { slug: 'doodle-clash' },
      select: { id: true, isActive: true },
    });
    if (!game || !game.isActive) {
      throw new AppError(503, 'GAME_UNAVAILABLE', 'Doodle Clash game catalog entry is missing.');
    }
    return game.id;
  }

  private serializeSchedule(schedule: any, userId: string): ScheduledGameDTO {
    const event = schedule.events?.[0] ?? null;
    const room = event?.rooms?.[0] ?? null;
    const participants = (room?.participants ?? []).filter((p: any) => p.status !== 'LEFT');
    const isRegistered = participants.some((p: any) => p.userId === userId);
    const startsAtDate = new Date(schedule.startsAt);
    const isExpired = startsAtDate.getTime() < Date.now() - 2 * 60 * 60 * 1000;
    const isJoinWindowOpen = startsAtDate.getTime() <= Date.now() + 15 * 60 * 1000 && !isExpired;

    let status: ScheduledGameDTO['status'] = 'UPCOMING';
    if (!schedule.isActive || event?.status === 'CANCELLED') {
      status = 'CANCELLED';
    } else if (isExpired || event?.status === 'COMPLETED') {
      status = 'EXPIRED';
    } else if (isJoinWindowOpen || event?.status === 'OPEN' || event?.status === 'IN_PROGRESS') {
      status = 'OPEN';
    }

    return {
      id: schedule.id,
      eventId: event?.id ?? null,
      roomId: room?.id ?? null,
      roomCode: room?.code ?? null,
      title: schedule.title,
      description: schedule.description ?? null,
      scheduleType: schedule.scheduleType,
      recurrenceRule: schedule.recurrenceRule ?? null,
      timezone: schedule.timezone,
      startsAt: startsAtDate.toISOString(),
      minPlayers: schedule.minPlayers,
      maxPlayers: schedule.maxPlayers,
      registeredCount: participants.length,
      isRegistered,
      status,
      isActive: schedule.isActive,
      createdAt: new Date(schedule.createdAt).toISOString(),
    };
  }

  async createSchedule(
    companyId: string,
    actorUserId: string,
    input: CreateScheduleInput,
  ): Promise<ScheduledGameDTO> {
    const gameId = await this.getDoodleClashGameId();
    const startsAt = new Date(input.startsAt);
    const code = generateRoomCode(6);

    const created = await this.db.$transaction(async (tx) => {
      const schedule = await tx.gameSchedule.create({
        data: {
          companyId,
          gameId,
          title: input.title,
          description: input.description ?? null,
          createdById: actorUserId,
          scheduleType: input.scheduleType,
          timezone: input.timezone,
          startsAt,
          recurrenceRule: input.recurrenceRule ?? null,
          nextRunAt: startsAt,
          minPlayers: input.minPlayers,
          maxPlayers: input.maxPlayers,
          isActive: true,
        },
      });

      const idempotencyKey = `schedule:${schedule.id}:${startsAt.toISOString()}`;
      const event = await tx.gameEvent.create({
        data: {
          companyId,
          gameId,
          scheduleId: schedule.id,
          title: input.title,
          eventType: 'SCHEDULED',
          scheduledFor: startsAt,
          timezone: input.timezone,
          status: 'SCHEDULED',
          idempotencyKey,
          createdById: actorUserId,
        },
      });

      const room = await tx.gameRoom.create({
        data: {
          companyId,
          gameId,
          gameEventId: event.id,
          code,
          name: input.title.slice(0, 120),
          mode: 'SCHEDULED',
          status: 'WAITING',
          hostUserId: actorUserId,
          minPlayers: input.minPlayers,
          maxPlayers: input.maxPlayers,
          roundDurationSeconds: 60,
          currentRoundNumber: 0,
          totalRounds: 0,
        },
      });

      return {
        ...schedule,
        events: [{ ...event, rooms: [{ ...room, participants: [] }] }],
      };
    });

    return this.serializeSchedule(created, actorUserId);
  }

  async listSchedules(companyId: string, userId: string): Promise<ScheduledGameDTO[]> {
    const schedules = await this.db.gameSchedule.findMany({
      where: { companyId },
      orderBy: { startsAt: 'asc' },
      include: {
        events: {
          orderBy: { scheduledFor: 'desc' },
          take: 1,
          include: {
            rooms: {
              take: 1,
              include: {
                participants: {
                  select: { userId: true, status: true },
                },
              },
            },
          },
        },
      },
    });

    return schedules.map((s) => this.serializeSchedule(s, userId));
  }

  async updateSchedule(
    companyId: string,
    userId: string,
    scheduleId: string,
    input: UpdateScheduleInput,
  ): Promise<ScheduledGameDTO> {
    const existing = await this.db.gameSchedule.findFirst({
      where: { id: scheduleId, companyId },
      include: {
        events: {
          take: 1,
          include: {
            rooms: {
              take: 1,
              include: { participants: { select: { userId: true, status: true } } },
            },
          },
        },
      },
    });

    if (!existing) {
      throw notFound('Scheduled game not found in your company workspace');
    }
    if (!existing.isActive) {
      throw conflict('Cannot edit a cancelled schedule');
    }
    if (input.startsAt && new Date(input.startsAt).getTime() <= Date.now()) {
      throw badRequest('Scheduled start time must be in the future');
    }

    const nextMin = input.minPlayers ?? existing.minPlayers;
    const nextMax = input.maxPlayers ?? existing.maxPlayers;
    if (nextMax < nextMin) {
      throw badRequest('Max players must be greater than or equal to min players');
    }

    const event = existing.events[0];
    const room = event?.rooms[0];

    await this.db.$transaction(async (tx) => {
      await tx.gameSchedule.update({
        where: { id: existing.id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.startsAt !== undefined
            ? { startsAt: new Date(input.startsAt), nextRunAt: new Date(input.startsAt) }
            : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          minPlayers: nextMin,
          maxPlayers: nextMax,
        },
      });

      if (event) {
        await tx.gameEvent.update({
          where: { id: event.id },
          data: {
            ...(input.title !== undefined ? { title: input.title } : {}),
            ...(input.startsAt !== undefined ? { scheduledFor: new Date(input.startsAt) } : {}),
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
          },
        });
      }

      if (room) {
        await tx.gameRoom.update({
          where: { id: room.id },
          data: {
            ...(input.title !== undefined ? { name: input.title.slice(0, 120) } : {}),
            minPlayers: nextMin,
            maxPlayers: nextMax,
          },
        });
      }
    });

    const refreshed = await this.listSchedules(companyId, userId);
    const updated = refreshed.find((s) => s.id === scheduleId);
    if (!updated) throw notFound('Schedule not found');
    return updated;
  }

  async cancelSchedule(
    companyId: string,
    userId: string,
    scheduleId: string,
  ): Promise<ScheduledGameDTO> {
    const existing = await this.db.gameSchedule.findFirst({
      where: { id: scheduleId, companyId },
      include: {
        events: {
          take: 1,
          include: {
            rooms: { take: 1 },
          },
        },
      },
    });

    if (!existing) {
      throw notFound('Scheduled game not found in your company workspace');
    }

    const event = existing.events[0];
    const room = event?.rooms[0];

    await this.db.$transaction(async (tx) => {
      await tx.gameSchedule.update({
        where: { id: existing.id },
        data: { isActive: false },
      });
      if (event) {
        await tx.gameEvent.update({
          where: { id: event.id },
          data: { status: 'CANCELLED' },
        });
      }
      if (room && room.status === 'WAITING') {
        await tx.gameRoom.update({
          where: { id: room.id },
          data: { status: 'CANCELLED', endedAt: new Date() },
        });
      }
    });

    const refreshed = await this.listSchedules(companyId, userId);
    const updated = refreshed.find((s) => s.id === scheduleId);
    if (!updated) throw notFound('Schedule not found');
    return updated;
  }

  async registerForSchedule(
    companyId: string,
    userId: string,
    membershipId: string,
    scheduleId: string,
  ): Promise<ScheduledGameDTO> {
    const schedule = await this.db.gameSchedule.findFirst({
      where: { id: scheduleId, companyId },
      include: {
        events: {
          take: 1,
          include: {
            rooms: {
              take: 1,
              include: { participants: true },
            },
          },
        },
      },
    });

    if (!schedule) {
      throw notFound('Scheduled game not found in your company workspace');
    }

    const dto = this.serializeSchedule(schedule, userId);
    if (dto.status === 'CANCELLED') {
      throw conflict('This scheduled game has been cancelled', undefined, 'SCHEDULE_CANCELLED');
    }
    if (dto.status === 'EXPIRED') {
      throw conflict('This scheduled game has already passed', undefined, 'SCHEDULE_EXPIRED');
    }

    const room = schedule.events[0]?.rooms[0];
    if (!room) {
      throw conflict('Room for this scheduled game is unavailable');
    }

    const existingPart = (room.participants ?? []).find((p: any) => p.userId === userId);
    if (existingPart && existingPart.status !== 'LEFT') {
      throw conflict('You are already registered for this scheduled game', undefined, 'ALREADY_REGISTERED');
    }

    const activeCount = (room.participants ?? []).filter((p: any) => p.status !== 'LEFT').length;
    if (activeCount >= schedule.maxPlayers) {
      throw conflict('This scheduled game is full', undefined, 'SCHEDULE_FULL');
    }

    if (existingPart && existingPart.status === 'LEFT') {
      await this.db.gameParticipant.update({
        where: { id: existingPart.id },
        data: { status: 'JOINED', leftAt: null },
      });
    } else {
      await this.db.gameParticipant.create({
        data: {
          companyId,
          roomId: room.id,
          userId,
          membershipId,
          status: 'JOINED',
        },
      });
    }

    const refreshed = await this.listSchedules(companyId, userId);
    return refreshed.find((s) => s.id === scheduleId)!;
  }

  async withdrawFromSchedule(
    companyId: string,
    userId: string,
    scheduleId: string,
  ): Promise<ScheduledGameDTO> {
    const schedule = await this.db.gameSchedule.findFirst({
      where: { id: scheduleId, companyId },
      include: {
        events: {
          take: 1,
          include: {
            rooms: {
              take: 1,
              include: { participants: true },
            },
          },
        },
      },
    });
    if (!schedule) {
      throw notFound('Scheduled game not found in your company workspace');
    }
    const room = schedule.events[0]?.rooms[0];
    const part = (room?.participants ?? []).find(
      (p: any) => p.userId === userId && p.status !== 'LEFT',
    );
    if (!part) {
      throw notFound('You are not registered for this scheduled game');
    }
    await this.db.gameParticipant.update({
      where: { id: part.id },
      data: { status: 'LEFT', leftAt: new Date() },
    });

    const refreshed = await this.listSchedules(companyId, userId);
    return refreshed.find((s) => s.id === scheduleId)!;
  }

  async getGameHistory(
    companyId: string,
    userId: string,
    scope: 'me' | 'company',
    limit = 20,
  ): Promise<GameHistoryItemDTO[]> {
    const rooms = await this.db.gameRoom.findMany({
      where: {
        companyId,
        status: 'COMPLETED',
        ...(scope === 'me'
          ? { participants: { some: { userId } } }
          : {}),
      },
      orderBy: { endedAt: 'desc' },
      take: limit,
      include: {
        tournament: { select: { id: true, name: true } },
        participants: {
          include: {
            user: { select: { id: true, displayName: true } },
          },
        },
      },
    });

    return rooms.map((room: any) => {
      const sorted = [...(room.participants ?? [])].sort(
        (a: any, b: any) => b.totalScore - a.totalScore,
      );
      const winner = sorted[0] ?? null;
      const myIdx = sorted.findIndex((p: any) => p.userId === userId);
      const me = myIdx >= 0 ? sorted[myIdx] : null;

      return {
        roomId: room.id,
        code: room.code,
        name: room.name,
        mode: room.mode,
        status: room.status,
        tournamentId: room.tournament?.id ?? null,
        tournamentName: room.tournament?.name ?? null,
        playerCount: sorted.length,
        totalRounds: room.totalRounds,
        winnerName: winner?.user?.displayName ?? null,
        winnerScore: winner?.totalScore ?? 0,
        myScore: me ? me.totalScore : null,
        myRank: myIdx >= 0 ? myIdx + 1 : null,
        startedAt: room.startedAt ? new Date(room.startedAt).toISOString() : null,
        endedAt: room.endedAt ? new Date(room.endedAt).toISOString() : null,
      };
    });
  }

  async getGameHistoryDetail(
    companyId: string,
    userId: string,
    roomId: string,
  ): Promise<GameHistoryDetailDTO> {
    const room = await this.db.gameRoom.findFirst({
      where: { id: roomId, companyId },
      include: {
        tournament: { select: { id: true, name: true } },
        participants: {
          include: {
            user: {
              select: { id: true, displayName: true, avatarColor: true },
            },
          },
        },
        rounds: {
          orderBy: { roundNumber: 'asc' },
          include: {
            drawer: { select: { displayName: true } },
          },
        },
      },
    });

    if (!room) {
      throw notFound('Game record not found in your company workspace');
    }

    const sorted = [...((room as any).participants ?? [])].sort(
      (a: any, b: any) => b.totalScore - a.totalScore,
    );
    const winner = sorted[0] ?? null;
    const myIdx = sorted.findIndex((p: any) => p.userId === userId);
    const me = myIdx >= 0 ? sorted[myIdx] : null;

    return {
      roomId: room.id,
      code: room.code,
      name: room.name,
      mode: room.mode,
      status: room.status,
      tournamentId: (room as any).tournament?.id ?? null,
      tournamentName: (room as any).tournament?.name ?? null,
      playerCount: sorted.length,
      totalRounds: room.totalRounds,
      winnerName: winner?.user?.displayName ?? null,
      winnerScore: winner?.totalScore ?? 0,
      myScore: me ? me.totalScore : null,
      myRank: myIdx >= 0 ? myIdx + 1 : null,
      startedAt: room.startedAt ? new Date(room.startedAt).toISOString() : null,
      endedAt: room.endedAt ? new Date(room.endedAt).toISOString() : null,
      players: sorted.map((p: any, idx: number) => ({
        userId: p.userId,
        displayName: p.user?.displayName ?? 'Player',
        avatarColor: p.user?.avatarColor ?? '#4F46E5',
        totalScore: p.totalScore,
        correctGuesses: p.correctGuesses,
        rank: idx + 1,
      })),
      rounds: ((room as any).rounds ?? []).map((r: any) => ({
        roundNumber: r.roundNumber,
        drawerName: r.drawer?.displayName ?? 'Player',
        status: r.status,
        // Never leak secretWord unless the round has completed!
        secretWord: r.status === 'COMPLETED' ? r.secretWord : null,
        correctGuesserCount: r.correctGuesserCount,
        completedAt: r.completedAt ? new Date(r.completedAt).toISOString() : null,
      })),
    };
  }

  async getAdminDashboard(companyId: string, userId: string) {
    const [
      totalEmployees,
      activeEmployees,
      pendingEmployees,
      pendingInvitations,
      totalGamesPlayed,
      gamesCompleted,
      activeTournaments,
      schedules,
      recentGames,
      leaderboard,
    ] = await Promise.all([
      this.db.membership.count({ where: { companyId, status: { not: 'REMOVED' } } }),
      this.db.membership.count({ where: { companyId, status: 'ACTIVE' } }),
      this.db.membership.count({ where: { companyId, status: 'PENDING_VERIFICATION' } }),
      this.db.invitation.count({
        where: { companyId, status: 'PENDING', expiresAt: { gt: new Date() } },
      }),
      this.db.gameRoom.count({ where: { companyId } }),
      this.db.gameRoom.count({ where: { companyId, status: 'COMPLETED' } }),
      this.db.tournament.count({
        where: { companyId, status: { in: ['REGISTRATION_OPEN', 'IN_PROGRESS'] } },
      }),
      this.listSchedules(companyId, userId),
      this.getGameHistory(companyId, userId, 'company', 5),
      this.leaderboardService.getCompanyLeaderboard(companyId, 'all', 5, 0),
    ]);

    const upcomingScheduledGames = schedules.filter(
      (s) => s.status === 'UPCOMING' || s.status === 'OPEN',
    );

    return {
      stats: {
        totalEmployees,
        activeEmployees,
        pendingEmployees,
        pendingInvitations,
        totalGamesPlayed,
        gamesCompleted,
        upcomingScheduledGamesCount: upcomingScheduledGames.length,
        activeTournaments,
      },
      upcomingScheduledGames: upcomingScheduledGames.slice(0, 5),
      recentGames,
      leaderboardPreview: leaderboard.entries,
    };
  }

  async getEmployeeDashboard(companyId: string, userId: string) {
    const [myStats, schedules, recentGames, tournaments] = await Promise.all([
      this.leaderboardService.getPlayerStats(companyId, userId, 'all'),
      this.listSchedules(companyId, userId),
      this.getGameHistory(companyId, userId, 'me', 5),
      this.db.tournament.findMany({
        where: { companyId, status: { in: ['REGISTRATION_OPEN', 'IN_PROGRESS'] } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          participants: { select: { userId: true, status: true } },
        },
      }),
    ]);

    const upcomingScheduledGames = schedules.filter(
      (s) => s.status === 'UPCOMING' || s.status === 'OPEN',
    );

    return {
      personalStats: myStats ?? {
        rank: null,
        totalPoints: 0,
        gamesPlayed: 0,
        gamesWon: 0,
        correctGuesses: 0,
        averagePointsPerGame: 0,
      },
      upcomingScheduledGames: upcomingScheduledGames.slice(0, 5),
      recentGames,
      activeTournaments: tournaments.map((t: any) => {
        const active = (t.participants ?? []).filter((p: any) => p.status !== 'WITHDRAWN');
        return {
          id: t.id,
          name: t.name,
          status: t.status,
          participantCount: active.length,
          maxParticipants: t.maxParticipants,
          isRegistered: active.some((p: any) => p.userId === userId),
        };
      }),
    };
  }
}

export const gameEventsService = new GameEventsService();

