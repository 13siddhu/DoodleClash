import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number');

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(
    /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/,
    'Please provide a valid domain (e.g. acme.com)',
  )
  .optional()
  .or(z.literal('').transform(() => undefined));

export const registerCompanySchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is required').max(120),
  companyDomain: domainSchema,
  timezone: z.string().trim().min(1).max(64).default('UTC'),
  adminName: z.string().trim().min(2, 'Admin name is required').max(100),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(255),
  password: passwordSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, 'Verification token is required').max(256),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(255),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(255),
  password: z.string().min(1, 'Password is required').max(128),
  companyId: z.string().uuid().optional(),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(100).optional(),
  avatarColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Avatar color must be a valid hex code')
    .optional(),
});

export type RegisterCompanyInput = z.infer<typeof registerCompanySchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
