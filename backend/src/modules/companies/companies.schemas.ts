import { z } from 'zod';

const domainSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255)
  .regex(
    /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/,
    'Please provide a valid domain (e.g. acme.com)',
  )
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));

export const updateCompanySchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  domain: domainSchema,
  timezone: z.string().trim().min(1).max(64).optional(),
  logoUrl: z
    .string()
    .trim()
    .url('Logo URL must be a valid URL')
    .max(500)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
});

export const memberIdParamsSchema = z.object({
  id: z.string().uuid('Invalid member ID'),
});

export const listMembersQuerySchema = z.object({
  status: z
    .enum(['INVITED', 'PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'REMOVED'])
    .optional(),
  role: z.enum(['COMPANY_ADMIN', 'EMPLOYEE']).optional(),
  search: z.string().trim().max(100).optional(),
});

export const updateMemberSchema = z
  .object({
    role: z.enum(['COMPANY_ADMIN', 'EMPLOYEE']).optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED', 'REMOVED']).optional(),
  })
  .refine((data) => data.role !== undefined || data.status !== undefined, {
    message: 'Provide at least one field to update (role or status)',
  });

export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;
export type ListMembersQuery = z.infer<typeof listMembersQuerySchema>;
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
