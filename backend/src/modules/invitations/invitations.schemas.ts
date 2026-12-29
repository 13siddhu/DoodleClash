import { z } from 'zod';

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .regex(/[a-z]/, 'Password must include a lowercase letter')
  .regex(/[A-Z]/, 'Password must include an uppercase letter')
  .regex(/[0-9]/, 'Password must include a number');

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(255),
  role: z.enum(['EMPLOYEE', 'COMPANY_ADMIN']).default('EMPLOYEE'),
});

export const bulkInvitationSchema = z.object({
  emails: z
    .array(z.string().trim().toLowerCase().email('Each entry must be a valid email address').max(255))
    .min(1, 'Provide at least one email address')
    .max(100, 'You can invite up to 100 employees at a time'),
  role: z.enum(['EMPLOYEE', 'COMPANY_ADMIN']).default('EMPLOYEE'),
});

export const listInvitationsQuerySchema = z.object({
  status: z.enum(['PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED']).optional(),
});

export const invitationIdParamsSchema = z.object({
  id: z.string().uuid('Invalid invitation ID'),
});

export const verifyInvitationParamsSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
});

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(16, 'Invitation token is required').max(256),
  email: z.string().trim().toLowerCase().email('Please provide a valid email address').max(255),
  displayName: z.string().trim().min(2, 'Name must be at least 2 characters').max(100).optional(),
  password: passwordSchema.optional(),
  existingAccountPassword: z.string().min(1).max(128).optional(),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type BulkInvitationInput = z.infer<typeof bulkInvitationSchema>;
export type ListInvitationsQuery = z.infer<typeof listInvitationsQuerySchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
