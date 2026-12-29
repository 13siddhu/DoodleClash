import crypto from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import { AppError } from '../utils/errors.js';

export interface WordChoice {
  id: string;
  word: string;
}

export class WordBankService {
  constructor(private readonly db: PrismaClient) {}

  async pickWordChoices(
    gameId: string,
    count: number,
    excludeWordIds: ReadonlySet<string>,
  ): Promise<WordChoice[]> {
    const words = await this.db.gameWord.findMany({
      where: {
        gameId,
        isActive: true,
      },
      select: {
        id: true,
        word: true,
      },
    });

    if (words.length === 0) {
      throw new AppError(
        503,
        'WORD_BANK_EMPTY',
        'No active game words are available. Run the database seed script first.',
      );
    }

    const fresh = words.filter((w) => !excludeWordIds.has(w.id));
    const pool = fresh.length >= count ? [...fresh] : [...words];

    // Fisher-Yates shuffle using CSPRNG so drawer word options are unpredictable.
    for (let i = pool.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }

    return pool.slice(0, Math.min(count, pool.length));
  }
}

