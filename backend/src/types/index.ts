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

export interface AuthenticatedContext {
  userId: string;
  email: string;
  platformRole: 'USER' | 'PLATFORM_ADMIN';
  activeCompanyId?: string;
  activeMembershipId?: string;
  activeCompanyRole?: 'COMPANY_ADMIN' | 'EMPLOYEE';
}
