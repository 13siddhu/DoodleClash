export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export interface HealthStatus {
  status: 'ok' | 'degraded';
  service: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  database: {
    configured: boolean;
    connected: boolean;
    latencyMs?: number;
    error?: string;
  };
}

export type CompanyRole = 'COMPANY_ADMIN' | 'EMPLOYEE';
export type PlatformRole = 'USER' | 'PLATFORM_ADMIN';
export type MembershipStatus =
  | 'INVITED'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'REMOVED';
export type GameMode = 'INSTANT' | 'SCHEDULED' | 'TOURNAMENT';
export type GameRoomStatus =
  | 'WAITING'
  | 'STARTING'
  | 'IN_PROGRESS'
  | 'ROUND_END'
  | 'COMPLETED'
  | 'CANCELLED';
export type RoundStatus = 'SELECTING_WORD' | 'DRAWING' | 'COMPLETED' | 'CANCELLED';
export type TournamentStatus =
  | 'DRAFT'
  | 'REGISTRATION_OPEN'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'CANCELLED';
