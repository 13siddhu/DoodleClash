import type { PrismaClient } from '@prisma/client';
import { prisma as defaultPrisma } from '../../config/prisma.js';
import type { LeaderboardPeriod } from './leaderboard.schemas.js';

export interface CompanyLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  totalPoints: number;
  gamesPlayed: number;
  gamesWon: number;
  correctGuesses: number;
  averagePointsPerGame: number;
}

export interface CompanyLeaderboardResponse {
  period: LeaderboardPeriod;
  periodStart: string | null;
  totalPlayers: number;
  entries: CompanyLeaderboardEntry[];
}

export function getPeriodStart(period: LeaderboardPeriod, now = new Date()): Date | null {
  if (period === 'all') return null;
  if (period === 'month') {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  }
  // ISO week start (Monday 00:00:00 UTC)
  const day = now.getUTCDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diffToMonday));
  return start;
}

export class LeaderboardService {
  constructor(private readonly db: PrismaClient = defaultPrisma) {}

  async computeAllEntries(
    companyId: string,
    period: LeaderboardPeriod,
  ): Promise<{ periodStart: Date | null; entries: CompanyLeaderboardEntry[] }> {
    const periodStart = getPeriodStart(period);

    const completedRooms = await this.db.gameRoom.findMany({
      where: {
        companyId,
        status: 'COMPLETED',
        ...(periodStart ? { endedAt: { gte: periodStart } } : {}),
      },
      select: {
        id: true,
        participants: {
          select: {
            userId: true,
            totalScore: true,
            correctGuesses: true,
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

    const statsByUser = new Map<
      string,
      {
        userId: string;
        displayName: string;
        avatarColor: string;
        avatarUrl: string | null;
        totalPoints: number;
        gamesPlayed: number;
        gamesWon: number;
        correctGuesses: number;
      }
    >();

    for (const room of completedRooms) {
      if (room.participants.length === 0) continue;
      const topScore = Math.max(...room.participants.map((p) => p.totalScore));

      for (const part of room.participants) {
        const existing = statsByUser.get(part.userId) ?? {
          userId: part.userId,
          displayName: part.user.displayName,
          avatarColor: part.user.avatarColor,
          avatarUrl: part.user.avatarUrl,
          totalPoints: 0,
          gamesPlayed: 0,
          gamesWon: 0,
          correctGuesses: 0,
        };

        existing.totalPoints += part.totalScore;
        existing.gamesPlayed += 1;
        existing.correctGuesses += part.correctGuesses;
        if (topScore > 0 && part.totalScore === topScore) {
          existing.gamesWon += 1;
        }
        statsByUser.set(part.userId, existing);
      }
    }

    const sorted = Array.from(statsByUser.values()).sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      if (b.gamesWon !== a.gamesWon) return b.gamesWon - a.gamesWon;
      if (b.correctGuesses !== a.correctGuesses) return b.correctGuesses - a.correctGuesses;
      return a.displayName.localeCompare(b.displayName);
    });

    let currentRank = 0;
    let prevPoints: number | null = null;
    let prevWins: number | null = null;
    let prevGuesses: number | null = null;

    const entries: CompanyLeaderboardEntry[] = sorted.map((row, idx) => {
      if (
        row.totalPoints !== prevPoints ||
        row.gamesWon !== prevWins ||
        row.correctGuesses !== prevGuesses
      ) {
        currentRank = idx + 1;
        prevPoints = row.totalPoints;
        prevWins = row.gamesWon;
        prevGuesses = row.correctGuesses;
      }

      return {
        rank: currentRank,
        userId: row.userId,
        displayName: row.displayName,
        avatarColor: row.avatarColor,
        avatarUrl: row.avatarUrl,
        totalPoints: row.totalPoints,
        gamesPlayed: row.gamesPlayed,
        gamesWon: row.gamesWon,
        correctGuesses: row.correctGuesses,
        averagePointsPerGame:
          row.gamesPlayed > 0 ? Math.round(row.totalPoints / row.gamesPlayed) : 0,
      };
    });

    return { periodStart, entries };
  }

  async getCompanyLeaderboard(
    companyId: string,
    period: LeaderboardPeriod,
    limit = 50,
    offset = 0,
  ): Promise<CompanyLeaderboardResponse> {
    const { periodStart, entries } = await this.computeAllEntries(companyId, period);
    return {
      period,
      periodStart: periodStart ? periodStart.toISOString() : null,
      totalPlayers: entries.length,
      entries: entries.slice(offset, offset + limit),
    };
  }

  async getPlayerStats(
    companyId: string,
    userId: string,
    period: LeaderboardPeriod,
  ): Promise<CompanyLeaderboardEntry | null> {
    const { entries } = await this.computeAllEntries(companyId, period);
    return entries.find((e) => e.userId === userId) ?? null;
  }
}

export const leaderboardService = new LeaderboardService();

