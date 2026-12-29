import type { PrismaClient, TournamentStatus } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import type { LeaderboardEntry } from '../../game-engine/types.js';
import {
  AppError,
  badRequest,
  conflict,
  notFound,
} from '../../utils/errors.js';
import type {
  CreateTournamentInput,
  ListTournamentsQuery,
  UpdateTournamentInput,
} from './tournaments.schemas.js';

export interface TournamentSummaryDTO {
  id: string;
  companyId: string;
  name: string;
  description: string | null;
  status: TournamentStatus;
  format: string;
  currentStage: string;
  groupSize: number;
  qualifiersPerGroup: number;
  maxParticipants: number;
  participantCount: number;
  isRegistered: boolean;
  winnerUserId: string | null;
  winnerName: string | null;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export interface TournamentParticipantDTO {
  id: string;
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  groupNumber: number | null;
  status: string;
  qualificationScore: number;
  finalScore: number;
  totalScore: number;
  rank: number | null;
  registeredAt: string;
}

export interface TournamentDetailDTO extends TournamentSummaryDTO {
  participants: TournamentParticipantDTO[];
  leaderboard: TournamentParticipantDTO[];
  rooms: Array<{
    id: string;
    code: string;
    name: string;
    status: string;
    currentRoundNumber: number;
    totalRounds: number;
    createdAt: string;
    endedAt: string | null;
  }>;
}

function toSummary(
  t: any,
  participantCount: number,
  isRegistered: boolean,
): TournamentSummaryDTO {
  return {
    id: t.id,
    companyId: t.companyId,
    name: t.name,
    description: t.description ?? null,
    status: t.status,
    format: t.format,
    currentStage: t.currentStage,
    groupSize: t.groupSize,
    qualifiersPerGroup: t.qualifiersPerGroup,
    maxParticipants: t.maxParticipants,
    participantCount,
    isRegistered,
    winnerUserId: t.winnerUserId ?? null,
    winnerName: t.winner?.displayName ?? null,
    registrationOpensAt: t.registrationOpensAt ? new Date(t.registrationOpensAt).toISOString() : null,
    registrationClosesAt: t.registrationClosesAt ? new Date(t.registrationClosesAt).toISOString() : null,
    startsAt: t.startsAt ? new Date(t.startsAt).toISOString() : null,
    endsAt: t.endsAt ? new Date(t.endsAt).toISOString() : null,
    createdAt: new Date(t.createdAt).toISOString(),
  };
}

function sortAndRankParticipants(participants: any[]): TournamentParticipantDTO[] {
  const active = participants
    .filter((p) => p.status !== 'WITHDRAWN')
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
      return (a.user?.displayName ?? '').localeCompare(b.user?.displayName ?? '');
    });

  let rank = 0;
  let prevTotal: number | null = null;
  return active.map((p, idx) => {
    if (p.totalScore !== prevTotal) {
      rank = idx + 1;
      prevTotal = p.totalScore;
    }
    return {
      id: p.id,
      userId: p.userId,
      displayName: p.user?.displayName ?? 'Player',
      avatarColor: p.user?.avatarColor ?? '#4F46E5',
      avatarUrl: p.user?.avatarUrl ?? null,
      groupNumber: p.groupNumber ?? null,
      status: p.status,
      qualificationScore: p.qualificationScore,
      finalScore: p.finalScore,
      totalScore: p.totalScore,
      rank: p.rank ?? rank,
      registeredAt: new Date(p.registeredAt).toISOString(),
    };
  });
}

export class TournamentsService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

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

  async createTournament(
    companyId: string,
    actorUserId: string,
    input: CreateTournamentInput,
  ): Promise<TournamentDetailDTO> {
    const gameId = await this.getDoodleClashGameId();
    const status: TournamentStatus = input.openRegistrationImmediately
      ? 'REGISTRATION_OPEN'
      : 'DRAFT';

    const created = await this.db.tournament.create({
      data: {
        companyId,
        gameId,
        name: input.name,
        description: input.description ?? null,
        status,
        format: 'QUALIFICATION_FINAL',
        currentStage: 'REGISTRATION',
        groupSize: input.groupSize,
        qualifiersPerGroup: input.qualifiersPerGroup,
        maxParticipants: input.maxParticipants,
        createdById: actorUserId,
        registrationOpensAt: input.registrationOpensAt ? new Date(input.registrationOpensAt) : null,
        registrationClosesAt: input.registrationClosesAt ? new Date(input.registrationClosesAt) : null,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
      },
      include: {
        winner: { select: { id: true, displayName: true } },
        participants: {
          include: {
            user: {
              select: { id: true, displayName: true, avatarColor: true, avatarUrl: true },
            },
          },
        },
        rooms: true,
      },
    });

    return {
      ...toSummary(created, 0, false),
      participants: [],
      leaderboard: [],
      rooms: [],
    };
  }

  async listTournaments(
    companyId: string,
    userId: string,
    query: ListTournamentsQuery,
  ): Promise<TournamentSummaryDTO[]> {
    const tournaments = await this.db.tournament.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        winner: { select: { id: true, displayName: true } },
        participants: {
          select: { userId: true, status: true },
        },
      },
    });

    return tournaments.map((t: any) => {
      const activeParticipants = t.participants.filter((p: any) => p.status !== 'WITHDRAWN');
      const isRegistered = activeParticipants.some((p: any) => p.userId === userId);
      return toSummary(t, activeParticipants.length, isRegistered);
    });
  }

  async getTournament(
    companyId: string,
    userId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const t = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
      include: {
        winner: { select: { id: true, displayName: true } },
        participants: {
          include: {
            user: {
              select: { id: true, displayName: true, avatarColor: true, avatarUrl: true },
            },
          },
        },
        rooms: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            currentRoundNumber: true,
            totalRounds: true,
            createdAt: true,
            endedAt: true,
          },
        },
      },
    });

    // Strict tenant isolation: 404 if tournament belongs to another company
    if (!t) {
      throw notFound('Tournament not found in your company workspace');
    }

    const activeParticipants = (t as any).participants.filter((p: any) => p.status !== 'WITHDRAWN');
    const isRegistered = activeParticipants.some((p: any) => p.userId === userId);
    const ranked = sortAndRankParticipants((t as any).participants);

    return {
      ...toSummary(t, activeParticipants.length, isRegistered),
      participants: ranked,
      leaderboard: ranked,
      rooms: ((t as any).rooms ?? []).map((r: any) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        status: r.status,
        currentRoundNumber: r.currentRoundNumber,
        totalRounds: r.totalRounds,
        createdAt: new Date(r.createdAt).toISOString(),
        endedAt: r.endedAt ? new Date(r.endedAt).toISOString() : null,
      })),
    };
  }

  async updateTournament(
    companyId: string,
    userId: string,
    tournamentId: string,
    input: UpdateTournamentInput,
  ): Promise<TournamentDetailDTO> {
    const existing = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
    });
    if (!existing) {
      throw notFound('Tournament not found in your company workspace');
    }
    if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
      throw conflict('Cannot edit a completed or cancelled tournament');
    }

    await this.db.tournament.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.maxParticipants !== undefined ? { maxParticipants: input.maxParticipants } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.registrationOpensAt !== undefined
          ? { registrationOpensAt: input.registrationOpensAt ? new Date(input.registrationOpensAt) : null }
          : {}),
        ...(input.registrationClosesAt !== undefined
          ? { registrationClosesAt: input.registrationClosesAt ? new Date(input.registrationClosesAt) : null }
          : {}),
        ...(input.startsAt !== undefined
          ? { startsAt: input.startsAt ? new Date(input.startsAt) : null }
          : {}),
        ...(input.endsAt !== undefined
          ? { endsAt: input.endsAt ? new Date(input.endsAt) : null }
          : {}),
      },
    });

    return this.getTournament(companyId, userId, tournamentId);
  }

  async registerParticipant(
    companyId: string,
    userId: string,
    membershipId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const tournament = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
      include: {
        participants: {
          select: { id: true, userId: true, status: true },
        },
      },
    });

    if (!tournament) {
      throw notFound('Tournament not found in your company workspace');
    }

    if (tournament.status !== 'REGISTRATION_OPEN') {
      throw conflict(
        'Registration is not currently open for this tournament',
        undefined,
        'REGISTRATION_CLOSED',
      );
    }

    const now = Date.now();
    if (
      tournament.registrationOpensAt &&
      tournament.registrationOpensAt.getTime() > now
    ) {
      throw conflict('Registration has not opened yet', undefined, 'REGISTRATION_NOT_OPEN');
    }
    if (
      tournament.registrationClosesAt &&
      tournament.registrationClosesAt.getTime() < now
    ) {
      throw conflict('Registration deadline has passed', undefined, 'REGISTRATION_CLOSED');
    }

    const existing = tournament.participants.find((p) => p.userId === userId);
    if (existing && existing.status !== 'WITHDRAWN') {
      throw conflict(
        'You are already registered for this tournament',
        undefined,
        'ALREADY_REGISTERED',
      );
    }

    const activeCount = tournament.participants.filter((p) => p.status !== 'WITHDRAWN').length;
    if (activeCount >= tournament.maxParticipants) {
      throw conflict('This tournament has reached its participant limit', undefined, 'TOURNAMENT_FULL');
    }

    if (existing && existing.status === 'WITHDRAWN') {
      await this.db.tournamentParticipant.update({
        where: { id: existing.id },
        data: { status: 'REGISTERED', registeredAt: new Date() },
      });
    } else {
      await this.db.tournamentParticipant.create({
        data: {
          companyId,
          tournamentId,
          userId,
          membershipId,
          status: 'REGISTERED',
        },
      });
    }

    return this.getTournament(companyId, userId, tournamentId);
  }

  async withdrawParticipant(
    companyId: string,
    userId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const tournament = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
    });
    if (!tournament) {
      throw notFound('Tournament not found in your company workspace');
    }
    if (tournament.status === 'COMPLETED' || tournament.status === 'CANCELLED') {
      throw conflict('Cannot withdraw from a completed or cancelled tournament');
    }

    const existing = await this.db.tournamentParticipant.findUnique({
      where: {
        tournamentId_userId: { tournamentId, userId },
      },
    });
    if (!existing || existing.status === 'WITHDRAWN') {
      throw notFound('You are not registered for this tournament');
    }

    await this.db.tournamentParticipant.update({
      where: { id: existing.id },
      data: { status: 'WITHDRAWN' },
    });

    return this.getTournament(companyId, userId, tournamentId);
  }

  async startTournament(
    companyId: string,
    userId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const tournament = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
      include: {
        participants: {
          where: { status: 'REGISTERED' },
          orderBy: { registeredAt: 'asc' },
        },
      },
    });
    if (!tournament) {
      throw notFound('Tournament not found in your company workspace');
    }
    if (tournament.status !== 'REGISTRATION_OPEN' && tournament.status !== 'DRAFT') {
      throw conflict('Only draft or open tournaments can be started');
    }
    if (tournament.participants.length < 3) {
      throw badRequest(
        'At least 3 registered players are required to start a tournament',
        undefined,
        'NOT_ENOUGH_PARTICIPANTS',
      );
    }

    const groupSize = Math.max(3, Math.min(8, tournament.groupSize));

    await this.db.$transaction(async (tx) => {
      for (let i = 0; i < tournament.participants.length; i++) {
        const groupNumber = Math.floor(i / groupSize) + 1;
        await tx.tournamentParticipant.update({
          where: { id: tournament.participants[i]!.id },
          data: { status: 'ACTIVE', groupNumber },
        });
      }

      await tx.tournament.update({
        where: { id: tournament.id },
        data: {
          status: 'IN_PROGRESS',
          currentStage: 'QUALIFICATION',
          startsAt: tournament.startsAt ?? new Date(),
        },
      });
    });

    return this.getTournament(companyId, userId, tournamentId);
  }

  async cancelTournament(
    companyId: string,
    userId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const existing = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
    });
    if (!existing) {
      throw notFound('Tournament not found in your company workspace');
    }
    if (existing.status === 'COMPLETED') {
      throw conflict('Completed tournaments cannot be cancelled');
    }

    await this.db.tournament.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED', endsAt: new Date() },
    });

    return this.getTournament(companyId, userId, tournamentId);
  }

  async completeTournament(
    companyId: string,
    userId: string,
    tournamentId: string,
  ): Promise<TournamentDetailDTO> {
    const tournament = await this.db.tournament.findFirst({
      where: { id: tournamentId, companyId },
      include: {
        participants: {
          where: { status: { not: 'WITHDRAWN' } },
        },
      },
    });
    if (!tournament) {
      throw notFound('Tournament not found in your company workspace');
    }
    if (tournament.status === 'CANCELLED') {
      throw conflict('Cancelled tournaments cannot be completed');
    }
    if (tournament.status === 'COMPLETED') {
      return this.getTournament(companyId, userId, tournamentId);
    }

    const sorted = [...tournament.participants].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.finalScore - a.finalScore;
    });

    const winner = sorted[0] ?? null;

    await this.db.$transaction(async (tx) => {
      for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i]!;
        const isWinner = winner && p.totalScore === winner.totalScore && p.totalScore > 0;
        await tx.tournamentParticipant.update({
          where: { id: p.id },
          data: {
            rank: i + 1,
            status: isWinner ? 'WINNER' : 'ELIMINATED',
          },
        });
      }

      await tx.tournament.update({
        where: { id: tournament.id },
        data: {
          status: 'COMPLETED',
          currentStage: 'COMPLETED',
          winnerUserId: winner && winner.totalScore > 0 ? winner.userId : null,
          endsAt: new Date(),
        },
      });
    });

    return this.getTournament(companyId, userId, tournamentId);
  }

  /**
   * Server-only hook called by GameManager when a tournament-linked GameRoom finishes.
   * Never exposed to clients — prevents score tampering.
   */
  async recordGameResult(input: {
    companyId: string;
    tournamentId: string;
    leaderboard: LeaderboardEntry[];
  }): Promise<void> {
    const tournament = await this.db.tournament.findFirst({
      where: { id: input.tournamentId, companyId: input.companyId },
    });
    if (!tournament || tournament.status !== 'IN_PROGRESS') return;

    const isFinalStage = tournament.currentStage === 'FINAL';

    await this.db.$transaction(async (tx) => {
      for (const entry of input.leaderboard) {
        const participant = await tx.tournamentParticipant.findUnique({
          where: {
            tournamentId_userId: {
              tournamentId: input.tournamentId,
              userId: entry.userId,
            },
          },
        });
        if (!participant || participant.status === 'WITHDRAWN') continue;

        await tx.tournamentParticipant.update({
          where: { id: participant.id },
          data: {
            ...(isFinalStage
              ? { finalScore: { increment: entry.totalScore } }
              : { qualificationScore: { increment: entry.totalScore } }),
            totalScore: { increment: entry.totalScore },
          },
        });
      }
    });
  }
}

export const tournamentsService = new TournamentsService();

