import { z } from 'zod';

export const createScheduleSchema = z
  .object({
    title: z.string().trim().min(2, 'Title must be at least 2 characters').max(140),
    description: z.string().trim().max(1000).optional().nullable(),
    startsAt: z.string().datetime({ offset: true, message: 'Provide a valid ISO date/time' }),
    timezone: z.string().trim().min(1).max(64).default('Asia/Kolkata'),
    minPlayers: z.number().int().min(3).max(8).default(3),
    maxPlayers: z.number().int().min(3).max(8).default(8),
    scheduleType: z.enum(['ONE_TIME', 'RECURRING']).default('ONE_TIME'),
    recurrenceRule: z.string().trim().max(255).optional().nullable(),
  })
  .refine((d) => d.maxPlayers >= d.minPlayers, {
    message: 'Max players must be greater than or equal to min players',
    path: ['maxPlayers'],
  })
  .refine((d) => new Date(d.startsAt).getTime() > Date.now(), {
    message: 'Scheduled start time must be in the future',
    path: ['startsAt'],
  });

export const updateScheduleSchema = z
  .object({
    title: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    startsAt: z.string().datetime({ offset: true }).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    minPlayers: z.number().int().min(3).max(8).optional(),
    maxPlayers: z.number().int().min(3).max(8).optional(),
  })
  .refine(
    (d) =>
      d.minPlayers === undefined ||
      d.maxPlayers === undefined ||
      d.maxPlayers >= d.minPlayers,
    { message: 'Max players must be >= min players', path: ['maxPlayers'] },
  );

export const idParamsSchema = z.object({
  id: z.string().uuid('Invalid identifier'),
});

export const historyQuerySchema = z.object({
  scope: z.enum(['me', 'company']).default('company'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

