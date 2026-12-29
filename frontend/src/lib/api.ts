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

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${appConfig.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const response = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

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
