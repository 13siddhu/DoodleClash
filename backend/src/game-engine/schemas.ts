import { z } from 'zod';
import { ALLOWED_BRUSH_COLORS, DEFAULT_GAME_CONFIG } from './config.js';

const uuidSchema = z.string().uuid('Invalid identifier');
const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{4,12}$/, 'Room code must be 4–12 letters or numbers');

export const socketRoomJoinSchema = z
  .object({
    roomId: uuidSchema.optional(),
    roomCode: roomCodeSchema.optional(),
  })
  .refine((data) => Boolean(data.roomId || data.roomCode), {
    message: 'Provide either roomId or roomCode',
  });

export const socketRoomLeaveSchema = z.object({
  roomId: uuidSchema,
});

export const socketGameReadySchema = z.object({
  roomId: uuidSchema,
  ready: z.boolean(),
});

export const socketGameStartSchema = z.object({
  roomId: uuidSchema,
});

export const socketWordSelectSchema = z.object({
  roomId: uuidSchema,
  roundId: uuidSchema,
  word: z.string().trim().min(1).max(80),
});

const normalizedPointSchema = z.object({
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
});

export const socketDrawStrokeSchema = z.object({
  roomId: uuidSchema,
  roundId: uuidSchema,
  strokeId: z.string().trim().min(1).max(64),
  start: normalizedPointSchema,
  end: normalizedPointSchema,
  color: z
    .string()
    .trim()
    .transform((c) => c.toUpperCase())
    .refine((c) => ALLOWED_BRUSH_COLORS.has(c), {
      message: 'Brush color is not in the allowed palette',
    }),
  width: z
    .number()
    .finite()
    .min(DEFAULT_GAME_CONFIG.minBrushWidth)
    .max(DEFAULT_GAME_CONFIG.maxBrushWidth),
  action: z.enum(['stroke', 'eraser']),
});

export const socketDrawClearSchema = z.object({
  roomId: uuidSchema,
  roundId: uuidSchema,
});

export const socketGuessSubmitSchema = z.object({
  roomId: uuidSchema,
  roundId: uuidSchema,
  guess: z.string().trim().min(1, 'Guess cannot be empty').max(DEFAULT_GAME_CONFIG.maxGuessLength),
});

export const socketNextRoundSchema = z.object({
  roomId: uuidSchema,
});

export const createRoomBodySchema = z.object({
  name: z.string().trim().min(2, 'Room name must be at least 2 characters').max(80),
  maxPlayers: z.number().int().min(3).max(8).default(8),
  roundDurationSeconds: z.number().int().min(30).max(120).default(60),
});

export const joinRoomBodySchema = z.object({
  code: roomCodeSchema,
});

export const roomIdParamsSchema = z.object({
  id: uuidSchema,
});

export const roomCodeParamsSchema = z.object({
  code: roomCodeSchema,
});

