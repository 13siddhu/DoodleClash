import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response, type Router } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { checkDatabaseConnection } from './config/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter as defaultAuthRouter } from './modules/auth/auth.routes.js';
import { companiesRouter as defaultCompaniesRouter } from './modules/companies/companies.routes.js';
import { invitationsRouter as defaultInvitationsRouter } from './modules/invitations/invitations.routes.js';
import { roomsRouter as defaultRoomsRouter } from './modules/rooms/rooms.routes.js';
import type { ApiResponse, HealthStatus } from './types/index.js';

export interface AppRouters {
  auth?: Router;
  companies?: Router;
  invitations?: Router;
  rooms?: Router;
}

export function createApp(routers?: AppRouters): Express {
  const app = express();

  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/v1/health', async (_req: Request, res: Response<ApiResponse<HealthStatus>>) => {
    const db = await checkDatabaseConnection();
    const status: HealthStatus = {
      status: db.connected || !env.DATABASE_URL ? 'ok' : 'degraded',
      service: 'doodle-clash-api',
      environment: env.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        configured: Boolean(env.DATABASE_URL),
        connected: db.connected,
        ...(db.latencyMs !== undefined ? { latencyMs: db.latencyMs } : {}),
        ...(db.error && env.NODE_ENV !== 'production' ? { error: db.error } : {}),
      },
      email: {
        provider: 'resend',
        configured: Boolean(env.RESEND_API_KEY),
      },
    };

    res.status(200).json({
      success: true,
      data: status,
    });
  });

  app.use('/api/v1/auth', routers?.auth ?? defaultAuthRouter);
  app.use('/api/v1/companies', routers?.companies ?? defaultCompaniesRouter);
  app.use('/api/v1/invitations', routers?.invitations ?? defaultInvitationsRouter);
  app.use('/api/v1/rooms', routers?.rooms ?? defaultRoomsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
