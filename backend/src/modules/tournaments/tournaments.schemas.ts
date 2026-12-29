import { z } from 'zod';

const isoDateOptional = z
  .string()
  .datetime({ offset: true, message: 'Provide a valid ISO datetime string' })
  .optional()
  .nullable();

export const createTournamentSchema = z
  .object({
    name: z.string().trim().min(3, 'Tournament name must be at least 3 characters').max(140),
    description: z.string().trim().max(1000).optional().nullable(),
    maxParticipants: z.number().int().min(3).max(64).default(32),
    groupSize: z.number().int().min(3).max(8).default(6),
    qualifiersPerGroup: z.number().int().min(1).max(4).default(2),
    registrationOpensAt: isoDateOptional,
    registrationClosesAt: isoDateOptional,
    startsAt: isoDateOptional,
    endsAt: isoDateOptional,
    openRegistrationImmediately: z.boolean().default(true),
  })
  .refine(
    (d) =>
      !d.registrationOpensAt ||
      !d.registrationClosesAt ||
      new Date(d.registrationClosesAt) >= new Date(d.registrationOpensAt),
    { message: 'Registration close date must be after open date', path: ['registrationClosesAt'] },
  )
  .refine(
    (d) => !d.startsAt || !d.endsAt || new Date(d.endsAt) >= new Date(d.startsAt),
    { message: 'Tournament end date must be after start date', path: ['endsAt'] },
  );

export const updateTournamentSchema = z.object({
  name: z.string().trim().min(3).max(140).optional(),
  description: z.string().trim().max(1000).optional().nullable(),
  maxParticipants: z.number().int().min(3).max(64).optional(),
  status: z.enum(['DRAFT', 'REGISTRATION_OPEN']).optional(),
  registrationOpensAt: isoDateOptional,
  registrationClosesAt: isoDateOptional,
  startsAt: isoDateOptional,
  endsAt: isoDateOptional,
});

export const tournamentIdParamsSchema = z.object({
  id: z.string().uuid('Invalid tournament ID'),
});

export const listTournamentsQuerySchema = z.object({
  status: z
    .enum(['DRAFT', 'REGISTRATION_OPEN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'])
    .optional(),
});

export const createTournamentRoomSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  groupNumber: z.number().int().min(1).max(20).optional(),
  maxPlayers: z.number().int().min(3).max(8).default(8),
  roundDurationSeconds: z.number().int().min(30).max(120).default(60),
});

export type CreateTournamentInput = z.infer<typeof createTournamentSchema>;
export type UpdateTournamentInput = z.infer<typeof updateTournamentSchema>;
export type CreateTournamentRoomInput = z.infer<typeof createTournamentRoomSchema>;
export type ListTournamentsQuery = z.infer<typeof listTournamentsQuerySchema>;

