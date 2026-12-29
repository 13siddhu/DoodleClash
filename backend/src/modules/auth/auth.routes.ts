import { Router, type RequestHandler } from 'express';
import { authenticate as defaultAuthenticate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { createAuthController } from './auth.controller.js';
import {
  loginSchema,
  registerCompanySchema,
  resendVerificationSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(options?: {
  service?: AuthService;
  authenticate?: RequestHandler;
}): Router {
  const router = Router();
  const controller = createAuthController(options?.service);
  const authGuard = options?.authenticate ?? defaultAuthenticate;

  router.post('/register-company', validateBody(registerCompanySchema), controller.registerCompany);
  router.post('/verify-email', validateBody(verifyEmailSchema), controller.verifyEmail);
  router.post(
    '/resend-verification',
    validateBody(resendVerificationSchema),
    controller.resendVerification,
  );
  router.post('/login', validateBody(loginSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.get('/me', authGuard, controller.me);
  router.patch('/me', authGuard, validateBody(updateProfileSchema), controller.updateMe);

  return router;
}

export const authRouter = createAuthRouter();
