import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from '../utils/errors.js';

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      next(new AppError(400, 'VALIDATION_ERROR', 'Invalid request body', result.error.flatten()));
      return;
    }
    req.body = result.data;
    next();
  };
}

export function validateParams<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.params);
    if (!result.success) {
      next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid path parameters', result.error.flatten()),
      );
      return;
    }
    req.params = result.data as Request['params'];
    next();
  };
}

export function validateQuery<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      next(
        new AppError(400, 'VALIDATION_ERROR', 'Invalid query parameters', result.error.flatten()),
      );
      return;
    }
    // Express 5 defines req.query as a getter; store validated fields on locals when needed
    // and ensure safe mutation fallback doesn't throw.
    try {
      Object.defineProperty(req, 'query', {
        value: result.data,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    } catch {
      // Fallback: leave req.query untouched if runtime forbids redefinition
    }
    next();
  };
}
