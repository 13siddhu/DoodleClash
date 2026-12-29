import crypto from 'node:crypto';

export interface GameConfig {
  minPlayers: number;
  maxPlayers: number;
  roundDurationSeconds: number;
  wordChoicesCount: number;
  baseGuessScore: number;
  timeBonusPerSecond: number;
  drawerRewardPerCorrectGuess: number;
  wordSelectionTimeoutSeconds: number;
  roundTransitionSeconds: number;
  disconnectGraceSeconds: number;
  drawerDisconnectGraceSeconds: number;
  finishedRoomRetentionSeconds: number;
  maxStrokesPerRound: number;
  maxStrokesPerSecond: number;
  maxGuessLength: number;
  maxGuessesPerWindow: number;
  guessWindowMs: number;
  minBrushWidth: number;
  maxBrushWidth: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  minPlayers: 3,
  maxPlayers: 8,
  roundDurationSeconds: 60,
  wordChoicesCount: 3,
  baseGuessScore: 500,
  timeBonusPerSecond: 10,
  drawerRewardPerCorrectGuess: 100,
  wordSelectionTimeoutSeconds: 15,
  roundTransitionSeconds: 5,
  disconnectGraceSeconds: 30,
  drawerDisconnectGraceSeconds: 15,
  finishedRoomRetentionSeconds: 600,
  maxStrokesPerRound: 5000,
  maxStrokesPerSecond: 60,
  maxGuessLength: 80,
  maxGuessesPerWindow: 8,
  guessWindowMs: 3000,
  minBrushWidth: 1,
  maxBrushWidth: 32,
};

export const ALLOWED_BRUSH_COLORS: ReadonlySet<string> = new Set([
  '#0F172A', // slate-900 / black
  '#475569', // slate-600 / gray
  '#EF4444', // red
  '#F97316', // orange
  '#F59E0B', // amber
  '#EAB308', // yellow
  '#22C55E', // green
  '#10B981', // emerald
  '#06B6D4', // cyan
  '#3B82F6', // blue
  '#6366F1', // indigo
  '#8B5CF6', // violet
  '#EC4899', // pink
  '#92400E', // brown
  '#FFFFFF', // white (eraser / highlight)
]);

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function resolveGameConfig(
  gameRecord?: {
    minPlayers?: number;
    maxPlayers?: number;
    roundDurationSeconds?: number;
    wordChoicesCount?: number;
    config?: unknown;
  } | null,
  overrides?: Partial<GameConfig>,
): GameConfig {
  const raw =
    gameRecord?.config && typeof gameRecord.config === 'object'
      ? (gameRecord.config as Record<string, unknown>)
      : {};

  const num = (val: unknown, fallback: number, min: number, max: number): number => {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return Math.min(max, Math.max(min, val));
    }
    return fallback;
  };

  return {
    ...DEFAULT_GAME_CONFIG,
    minPlayers: num(gameRecord?.minPlayers, DEFAULT_GAME_CONFIG.minPlayers, 2, 8),
    maxPlayers: num(gameRecord?.maxPlayers, DEFAULT_GAME_CONFIG.maxPlayers, 3, 16),
    roundDurationSeconds: num(
      gameRecord?.roundDurationSeconds,
      DEFAULT_GAME_CONFIG.roundDurationSeconds,
      10,
      180,
    ),
    wordChoicesCount: num(
      gameRecord?.wordChoicesCount,
      DEFAULT_GAME_CONFIG.wordChoicesCount,
      2,
      5,
    ),
    baseGuessScore: num(raw.baseGuessScore, DEFAULT_GAME_CONFIG.baseGuessScore, 100, 2000),
    timeBonusPerSecond: num(
      raw.timeBonusPerSecond,
      DEFAULT_GAME_CONFIG.timeBonusPerSecond,
      1,
      100,
    ),
    drawerRewardPerCorrectGuess: num(
      raw.drawerRewardPerCorrectGuess,
      DEFAULT_GAME_CONFIG.drawerRewardPerCorrectGuess,
      10,
      1000,
    ),
    wordSelectionTimeoutSeconds: num(
      raw.wordSelectionTimeoutSeconds,
      DEFAULT_GAME_CONFIG.wordSelectionTimeoutSeconds,
      5,
      60,
    ),
    roundTransitionSeconds: num(
      raw.roundTransitionSeconds,
      DEFAULT_GAME_CONFIG.roundTransitionSeconds,
      2,
      30,
    ),
    ...overrides,
  };
}

export function generateRoomCode(length = 6): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i]! % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function normalizeGuess(input: string): string {
  return input.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function generateWordHint(word: string): string {
  return word
    .split('')
    .map((ch) => (ch === ' ' ? '  ' : ch === '-' ? '-' : '_'))
    .join(' ');
}

