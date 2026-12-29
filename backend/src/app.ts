import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response, type Router } from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { checkDatabaseConnection } from './config/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter as defaultAuthRouter } from './modules/auth/auth.routes.js';
import { companiesRouter as defaultCompaniesRouter } from './modules/companies/companies.routes.js';
import {
  dashboardRouter as defaultDashboardRouter,
  historyRouter as defaultHistoryRouter,
  schedulesRouter as defaultSchedulesRouter,
} from './modules/game-events/game-events.routes.js';
import { invitationsRouter as defaultInvitationsRouter } from './modules/invitations/invitations.routes.js';
import { leaderboardRouter as defaultLeaderboardRouter } from './modules/leaderboard/leaderboard.routes.js';
import { roomsRouter as defaultRoomsRouter } from './modules/rooms/rooms.routes.js';
import { tournamentsRouter as defaultTournamentsRouter } from './modules/tournaments/tournaments.routes.js';
import type { ApiResponse, HealthStatus } from './types/index.js';
import { AppError } from './utils/errors.js';

export interface AppRouters {
  auth?: Router;
  companies?: Router;
  invitations?: Router;
  rooms?: Router;
  leaderboard?: Router;
  tournaments?: Router;
  schedules?: Router;
  history?: Router;
  dashboard?: Router;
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
        callback(new AppError(403, 'CORS_ORIGIN_DENIED', `Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Lightweight CSRF protection for cookie-authenticated auth endpoints:
  // when a browser sends an Origin header, enforce that it matches allowed CORS origins.
  app.use('/api/v1/auth', (req, _res, next) => {
    if (req.method === 'POST' && (req.path === '/refresh' || req.path === '/logout')) {
      const origin = req.headers.origin;
      if (typeof origin === 'string' && !env.corsOrigins.includes(origin)) {
        next(new AppError(403, 'CSRF_ORIGIN_DENIED', 'Cross-site auth request blocked'));
        return;
      }
    }
    next();
  });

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
  app.use('/api/v1/leaderboard', routers?.leaderboard ?? defaultLeaderboardRouter);
  app.use('/api/v1/tournaments', routers?.tournaments ?? defaultTournamentsRouter);
  app.use('/api/v1/schedules', routers?.schedules ?? defaultSchedulesRouter);
  app.use('/api/v1/history', routers?.history ?? defaultHistoryRouter);
  app.use('/api/v1/dashboard', routers?.dashboard ?? defaultDashboardRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
