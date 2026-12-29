export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function badRequest(message: string, details?: unknown, code = 'BAD_REQUEST'): AppError {
  return new AppError(400, code, message, details);
}

export function unauthorized(message = 'Authentication required', code = 'UNAUTHORIZED'): AppError {
  return new AppError(401, code, message);
}

export function forbidden(
  message = 'You do not have permission to perform this action',
  code = 'FORBIDDEN',
): AppError {
  return new AppError(403, code, message);
}

export function notFound(message = 'Resource not found', code = 'NOT_FOUND'): AppError {
  return new AppError(404, code, message);
}

export function conflict(message: string, details?: unknown, code = 'CONFLICT'): AppError {
  return new AppError(409, code, message, details);
}

export function gone(message: string, code = 'GONE'): AppError {
  return new AppError(410, code, message);
}
