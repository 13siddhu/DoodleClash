import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanString = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    return val === 'true' || val === '1';
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  DIRECT_URL: z.string().min(1).optional(),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  JWT_REFRESH_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  COOKIE_SECURE: booleanString,
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).optional(),
  INVITATION_EXPIRES_HOURS: z.coerce.number().int().positive().max(720).default(72),
  VERIFICATION_TOKEN_EXPIRES_HOURS: z.coerce.number().int().positive().max(168).default(24),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().default('Doodle Clash <onboarding@resend.dev>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  throw new Error('Failed to validate environment variables');
}

function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '*') return trimmed;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

const rawCorsOrigins = parsed.data.CORS_ORIGINS.split(',')
  .map(normalizeOrigin)
  .filter(Boolean);

if (parsed.data.NODE_ENV === 'production' && rawCorsOrigins.includes('*')) {
  throw new Error(
    'Invalid CORS configuration: wildcard "*" origin is not permitted in production with credentialed requests',
  );
}

const corsOrigins = Array.from(
  new Set([...rawCorsOrigins, normalizeOrigin(parsed.data.FRONTEND_URL)]),
);

const cookieSecure = parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === 'production';
const cookieSameSite =
  parsed.data.COOKIE_SAME_SITE ?? (parsed.data.NODE_ENV === 'production' ? 'none' : 'lax');

if (cookieSameSite === 'none' && !cookieSecure) {
  throw new Error('Invalid cookie configuration: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true');
}

export const env = {
  ...parsed.data,
  corsOrigins,
  cookieSecure,
  cookieSameSite,
};
