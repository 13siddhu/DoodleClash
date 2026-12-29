import { appConfig } from './config';
import type { ApiErrorResponse, ApiResponse } from '@/types/api';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let inMemoryAccessToken: string | null = null;
let inMemoryCompanyId: string | null = null;
let refreshHandler: (() => Promise<string | null>) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAccessToken;
}

export function setActiveCompanyHeader(companyId: string | null): void {
  inMemoryCompanyId = companyId;
}

export function getActiveCompanyHeader(): string | null {
  return inMemoryCompanyId;
}

export function registerRefreshHandler(handler: () => Promise<string | null>): void {
  refreshHandler = handler;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean; skipAuthHeader?: boolean } = {},
): Promise<T> {
  const { skipAuthRefresh = false, skipAuthHeader = false, headers: customHeaders, ...rest } = options;
  const url = `${appConfig.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers = new Headers(customHeaders);
  if (!headers.has('Content-Type') && rest.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (!skipAuthHeader && inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  if (!skipAuthHeader && inMemoryCompanyId && !headers.has('X-Company-Id')) {
    headers.set('X-Company-Id', inMemoryCompanyId);
  }

  const response = await fetch(url, {
    ...rest,
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && !skipAuthRefresh && refreshHandler && !path.startsWith('/auth/')) {
    const newToken = await refreshHandler();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      const retryResponse = await fetch(url, {
        ...rest,
        credentials: 'include',
        headers,
      });
      const retryPayload = (await retryResponse.json()) as ApiResponse<T> | ApiErrorResponse;
      if (!retryResponse.ok || !retryPayload.success) {
        const err = !retryPayload.success ? retryPayload.error : null;
        throw new ApiClientError(
          retryResponse.status,
          err?.code ?? 'REQUEST_FAILED',
          err?.message ?? `Request failed with status ${retryResponse.status}`,
          err?.details,
        );
      }
      return retryPayload.data;
    }
  }

  const payload = (await response.json()) as ApiResponse<T> | ApiErrorResponse;

  if (!response.ok || !payload.success) {
    const errorPayload = !payload.success ? payload.error : null;
    throw new ApiClientError(
      response.status,
      errorPayload?.code ?? 'REQUEST_FAILED',
      errorPayload?.message ?? `Request failed with status ${response.status}`,
      errorPayload?.details,
    );
  }

  return payload.data;
}
