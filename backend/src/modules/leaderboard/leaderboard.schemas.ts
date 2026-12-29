import { z } from 'zod';

export const leaderboardQuerySchema = z.object({
  period: z.enum(['all', 'month', 'week']).default('all'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type LeaderboardPeriod = 'all' | 'month' | 'week';
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;

