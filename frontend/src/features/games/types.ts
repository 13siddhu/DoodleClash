import type { GameMode, GameRoomStatus, RoundStatus } from '@/types/api';

export const BRUSH_COLORS = [
  '#0F172A',
  '#475569',
  '#EF4444',
  '#F97316',
  '#F59E0B',
  '#EAB308',
  '#22C55E',
  '#10B981',
  '#06B6D4',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#92400E',
] as const;

export const BRUSH_SIZES = [3, 6, 12, 20] as const;

export type DrawActionType = 'stroke' | 'eraser';

export interface NormalizedPoint {
  x: number;
  y: number;
}

export interface DrawStrokePayload {
  roomId: string;
  roundId: string;
  strokeId: string;
  start: NormalizedPoint;
  end: NormalizedPoint;
  color: string;
  width: number;
  action: DrawActionType;
}

export interface PlayerSnapshot {
  userId: string;
  membershipId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  status: 'JOINED' | 'ACTIVE' | 'DISCONNECTED' | 'LEFT';
  isHost: boolean;
  isReady: boolean;
  isDrawing: boolean;
  hasDrawn: boolean;
  hasGuessedCorrectly: boolean;
  totalScore: number;
  correctGuesses: number;
  drawOrder: number | null;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
  totalScore: number;
  correctGuesses: number;
}

export interface RoundPublicSnapshot {
  roundId: string;
  roundNumber: number;
  totalRounds: number;
  drawerUserId: string;
  drawerName: string;
  status: RoundStatus;
  wordHint: string | null;
  startedAt: string | null;
  endsAt: string | null;
  remainingMs: number;
  drawDurationSeconds: number;
  correctGuesserCount: number;
  selectionEndsAt: string | null;
}

export interface RoomPublicState {
  roomId: string;
  companyId: string;
  code: string;
  name: string;
  mode: GameMode;
  status: GameRoomStatus;
  hostUserId: string;
  minPlayers: number;
  maxPlayers: number;
  roundDurationSeconds: number;
  currentRoundNumber: number;
  totalRounds: number;
  players: PlayerSnapshot[];
  leaderboard: LeaderboardEntry[];
  currentRound: RoundPublicSnapshot | null;
  serverTime: string;
}

export interface RoundScoreSummary {
  userId: string;
  displayName: string;
  role: 'GUESSER' | 'DRAWER';
  pointsAwarded: number;
  totalScore: number;
  secondsRemaining: number | null;
}

export interface RoundEndedEvent {
  roomId: string;
  roundId: string;
  roundNumber: number;
  secretWord: string;
  reason: 'ALL_GUESSED' | 'TIME_EXPIRED' | 'DRAWER_DISCONNECTED' | 'DRAWER_LEFT' | 'CANCELLED';
  drawerUserId: string;
  drawerReward: number;
  correctGuesserCount: number;
  roundScores: RoundScoreSummary[];
  leaderboard: LeaderboardEntry[];
  nextRoundStartsAt: string | null;
  isFinalRound: boolean;
}

export interface GameEndedEvent {
  roomId: string;
  code: string;
  leaderboard: LeaderboardEntry[];
  winners: LeaderboardEntry[];
  totalRoundsPlayed: number;
  endedAt: string;
}

export interface AckResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

export interface JoinRoomAckData {
  room: RoomPublicState;
  strokes: DrawStrokePayload[];
  drawerWordOptions?: string[];
  drawerSecretWord?: string;
}

