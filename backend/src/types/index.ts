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
  email: {
    provider: 'resend';
    configured: boolean;
  };
}

export type PlatformRoleType = 'USER' | 'PLATFORM_ADMIN';
export type CompanyRoleType = 'COMPANY_ADMIN' | 'EMPLOYEE';
export type MembershipStatusType =
  | 'INVITED'
  | 'PENDING_VERIFICATION'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'REMOVED';
export type CompanyStatusType = 'PENDING_VERIFICATION' | 'ACTIVE' | 'SUSPENDED';

export interface AuthenticatedContext {
  userId: string;
  email: string;
  platformRole: PlatformRoleType;
  tokenCompanyId?: string;
}

export interface TenantContext {
  companyId: string;
  companyName: string;
  companySlug: string;
  companyStatus: CompanyStatusType;
  membershipId: string;
  role: CompanyRoleType;
  membershipStatus: MembershipStatusType;
}

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: 'resend';
  messageId?: string;
  reason?: 'RESEND_NOT_CONFIGURED' | 'PROVIDER_ERROR';
  error?: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
      tenant?: TenantContext;
    }
  }
}
