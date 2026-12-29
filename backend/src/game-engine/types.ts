import type { GameMode, GameRoomStatus, RoundStatus } from '@prisma/client';

export type DrawActionType = 'stroke' | 'eraser';

export interface NormalizedPoint {
  x: number; // 0..1 relative to canvas width
  y: number; // 0..1 relative to canvas height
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

export type RoundEndReason =
  | 'ALL_GUESSED'
  | 'TIME_EXPIRED'
  | 'DRAWER_DISCONNECTED'
  | 'DRAWER_LEFT'
  | 'CANCELLED';

export interface RoundEndedEvent {
  roomId: string;
  roundId: string;
  roundNumber: number;
  secretWord: string;
  reason: RoundEndReason;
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

export interface ClientToServerEvents {
  'room:join': (payload: { roomCode?: string; roomId?: string }, ack?: (res: AckResult<JoinRoomAckData>) => void) => void;
  'room:leave': (payload: { roomId: string }, ack?: (res: AckResult<{ left: true }>) => void) => void;
  'game:ready': (payload: { roomId: string; ready: boolean }, ack?: (res: AckResult<{ ready: boolean }>) => void) => void;
  'game:start': (payload: { roomId: string }, ack?: (res: AckResult<{ started: true }>) => void) => void;
  'word:select': (payload: { roomId: string; roundId: string; word: string }, ack?: (res: AckResult<{ selected: true }>) => void) => void;
  'draw:stroke': (payload: DrawStrokePayload, ack?: (res: AckResult<{ accepted: true }>) => void) => void;
  'draw:clear': (payload: { roomId: string; roundId: string }, ack?: (res: AckResult<{ cleared: true }>) => void) => void;
  'guess:submit': (payload: { roomId: string; roundId: string; guess: string }, ack?: (res: AckResult<{ correct: boolean; pointsAwarded?: number; alreadyGuessed?: boolean }>) => void) => void;
  'game:next-round': (payload: { roomId: string }, ack?: (res: AckResult<{ advanced: true }>) => void) => void;
}

export interface ServerToClientEvents {
  'system:connected': (payload: { message: string; timestamp: string }) => void;
  'room:state': (payload: RoomPublicState) => void;
  'player:joined': (payload: { roomId: string; player: PlayerSnapshot; playerCount: number }) => void;
  'player:left': (payload: { roomId: string; userId: string; displayName: string; reason: 'left' | 'disconnected'; playerCount: number }) => void;
  'game:started': (payload: { roomId: string; totalRounds: number; drawOrder: string[]; state: RoomPublicState }) => void;
  'round:started': (payload: { roomId: string; round: RoundPublicSnapshot; drawerWordOptions?: string[]; drawerSecretWord?: string }) => void;
  'round:timer': (payload: { roomId: string; roundId: string; remainingSeconds: number; endsAt: string; phase: 'SELECTING_WORD' | 'DRAWING'; serverTime: string }) => void;
  'draw:stroke': (payload: DrawStrokePayload) => void;
  'draw:cleared': (payload: { roomId: string; roundId: string; clearedByUserId: string }) => void;
  'guess:correct': (payload: { roomId: string; roundId: string; userId: string; displayName: string; pointsAwarded: number; secondsRemaining: number; totalScore: number; correctGuesserCount: number }) => void;
  'guess:incorrect': (payload: { roomId: string; roundId: string; message: string; remainingAttemptsHint?: string }) => void;
  'round:ended': (payload: RoundEndedEvent) => void;
  'leaderboard:updated': (payload: { roomId: string; leaderboard: LeaderboardEntry[] }) => void;
  'game:ended': (payload: GameEndedEvent) => void;
}

