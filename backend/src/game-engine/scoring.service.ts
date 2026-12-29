import type { PrismaClient } from '@prisma/client';
import type { GameConfig } from './config.js';
import type { LeaderboardEntry, PlayerSnapshot } from './types.js';

export class ScoringService {
  constructor(private readonly db: PrismaClient | null = null) {}

  calculateCorrectGuessScore(secondsRemaining: number, config: GameConfig): number {
    const safeSeconds = Math.max(0, Math.floor(secondsRemaining));
    return config.baseGuessScore + config.timeBonusPerSecond * safeSeconds;
  }

  calculateDrawerReward(correctGuesserCount: number, config: GameConfig): number {
    const safeCount = Math.max(0, Math.floor(correctGuesserCount));
    return safeCount * config.drawerRewardPerCorrectGuess;
  }

  buildLeaderboard(
    players: Array<
      Pick<
        PlayerSnapshot,
        'userId' | 'displayName' | 'avatarColor' | 'avatarUrl' | 'totalScore' | 'correctGuesses'
      >
    >,
  ): LeaderboardEntry[] {
    const sorted = [...players].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.correctGuesses !== a.correctGuesses) return b.correctGuesses - a.correctGuesses;
      return a.displayName.localeCompare(b.displayName);
    });

    let currentRank = 0;
    let prevScore: number | null = null;
    let prevGuesses: number | null = null;

    return sorted.map((player, index) => {
      if (player.totalScore !== prevScore || player.correctGuesses !== prevGuesses) {
        currentRank = index + 1;
        prevScore = player.totalScore;
        prevGuesses = player.correctGuesses;
      }
      return {
        rank: currentRank,
        userId: player.userId,
        displayName: player.displayName,
        avatarColor: player.avatarColor,
        avatarUrl: player.avatarUrl,
        totalScore: player.totalScore,
        correctGuesses: player.correctGuesses,
      };
    });
  }

  async persistCorrectGuess(input: {
    companyId: string;
    roomId: string;
    roundId: string;
    userId: string;
    points: number;
    secondsRemaining: number;
    guessTimeMs: number;
  }): Promise<boolean> {
    if (!this.db) return true;

    try {
      await this.db.$transaction(async (tx) => {
        await tx.gameScore.create({
          data: {
            companyId: input.companyId,
            roomId: input.roomId,
            roundId: input.roundId,
            userId: input.userId,
            role: 'GUESSER',
            reason: 'CORRECT_GUESS',
            points: input.points,
            bonusPoints: 0,
            secondsRemaining: input.secondsRemaining,
            guessTimeMs: input.guessTimeMs,
          },
        });

        await tx.gameParticipant.update({
          where: {
            roomId_userId: {
              roomId: input.roomId,
              userId: input.userId,
            },
          },
          data: {
            totalScore: { increment: input.points },
            correctGuesses: { increment: 1 },
          },
        });

        await tx.gameRound.update({
          where: { id: input.roundId },
          data: {
            correctGuesserCount: { increment: 1 },
          },
        });
      });
      return true;
    } catch (error) {
      // Unique constraint violation means this player was already scored for this round.
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        (error as { code?: string }).code === 'P2002'
      ) {
        return false;
      }
      throw error;
    }
  }

  async persistDrawerReward(input: {
    companyId: string;
    roomId: string;
    roundId: string;
    drawerUserId: string;
    points: number;
  }): Promise<void> {
    if (!this.db || input.points <= 0) return;

    await this.db.$transaction(async (tx) => {
      const existing = await tx.gameScore.findUnique({
        where: {
          roundId_userId_reason: {
            roundId: input.roundId,
            userId: input.drawerUserId,
            reason: 'DRAWER_REWARD',
          },
        },
        select: { id: true, points: true },
      });

      if (existing) {
        const delta = input.points - existing.points;
        if (delta !== 0) {
          await tx.gameScore.update({
            where: { id: existing.id },
            data: { points: input.points },
          });
          await tx.gameParticipant.update({
            where: {
              roomId_userId: {
                roomId: input.roomId,
                userId: input.drawerUserId,
              },
            },
            data: {
              totalScore: { increment: delta },
            },
          });
        }
        return;
      }

      await tx.gameScore.create({
        data: {
          companyId: input.companyId,
          roomId: input.roomId,
          roundId: input.roundId,
          userId: input.drawerUserId,
          role: 'DRAWER',
          reason: 'DRAWER_REWARD',
          points: input.points,
          bonusPoints: 0,
        },
      });

      await tx.gameParticipant.update({
        where: {
          roomId_userId: {
            roomId: input.roomId,
            userId: input.drawerUserId,
          },
        },
        data: {
          totalScore: { increment: input.points },
        },
      });
    });
  }
}

