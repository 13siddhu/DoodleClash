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
  email?: {
    provider: 'resend';
    configured: boolean;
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

export interface EmailDeliveryResult {
  delivered: boolean;
  provider: 'resend';
  messageId?: string;
  reason?: 'RESEND_NOT_CONFIGURED' | 'PROVIDER_ERROR';
  error?: string;
}

export interface SafeUser {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  avatarColor: string;
  platformRole: PlatformRole;
  status: string;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserMembershipSummary {
  membershipId: string;
  companyId: string;
  companyName: string;
  companySlug: string;
  companyDomain: string | null;
  companyTimezone: string;
  companyStatus: string;
  role: CompanyRole;
  status: MembershipStatus;
  joinedAt: string | null;
}

export interface AuthSessionResponse {
  accessToken: string;
  expiresIn: string;
  user: SafeUser;
  memberships: UserMembershipSummary[];
  activeCompanyId: string | null;
}

export interface RegisterCompanyResponse {
  company: {
    id: string;
    name: string;
    slug: string;
    domain: string | null;
    timezone: string;
    status: string;
  };
  user: SafeUser;
  emailDelivery: EmailDeliveryResult;
  verificationRequired: true;
}

export interface CompanyProfile {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  logoUrl: string | null;
  timezone: string;
  status: string;
  emailVerifiedAt: string | null;
  createdAt: string;
  stats: {
    activeMembers: number;
    pendingMembers: number;
    suspendedMembers: number;
    adminCount: number;
    pendingInvitations: number;
  };
}

export interface CompanyMember {
  id: string;
  userId: string;
  role: CompanyRole;
  status: MembershipStatus;
  joinedAt: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    avatarColor: string;
    emailVerifiedAt: string | null;
    lastLoginAt: string | null;
    status: string;
  };
}

export interface InvitationRecord {
  id: string;
  email: string;
  role: CompanyRole;
  status: string;
  effectiveStatus: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedBy: {
    id: string;
    displayName: string;
    email: string;
  };
}

export interface VerifyInvitationResponse {
  companyName: string;
  companySlug: string;
  email: string;
  role: CompanyRole;
  expiresAt: string;
  existingUser: boolean;
}

export interface BulkInvitationResponse {
  invited: Array<{ email: string; invitationId: string; emailDelivery: EmailDeliveryResult }>;
  skipped: Array<{ email: string; reason: string }>;
  failed: Array<{ email: string; reason: string }>;
}

export interface AcceptInvitationResponse {
  accepted: true;
  companyName: string;
  role: CompanyRole;
  membershipStatus: 'ACTIVE' | 'PENDING_VERIFICATION';
  verificationRequired: boolean;
  emailDelivery?: EmailDeliveryResult;
}
