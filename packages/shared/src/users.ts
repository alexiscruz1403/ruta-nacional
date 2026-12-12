import { z } from 'zod';
import { passwordSchema, roleSchema, type Role } from './auth';
import { emailSchema, optionalText, queryBoolean, requiredText, uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';

const userFields = {
  fullName: requiredText(150, 'El nombre'),
  email: emailSchema,
  role: roleSchema,
  branchId: z.preprocess((v) => (v === '' ? null : v), uuidSchema.nullable().optional()),
  docNumber: optionalText(20),
  phone: optionalText(30),
};

const SELLER_BRANCH = {
  message: 'Elegí la sucursal del vendedor.',
  path: ['branchId'],
};

export const createUserSchema = z
  .object({ ...userFields, password: passwordSchema })
  .refine((u) => u.role !== 'SELLER' || Boolean(u.branchId), SELLER_BRANCH);
export type CreateUserInput = z.infer<typeof createUserSchema>;

/** Partial edit. The SELLER-needs-a-branch rule is checked against the stored user in the API. */
export const updateUserSchema = z.object({
  fullName: userFields.fullName.optional(),
  email: emailSchema.optional(),
  role: roleSchema.optional(),
  branchId: userFields.branchId,
  docNumber: userFields.docNumber,
  phone: userFields.phone,
  // Empty means "keep the current password" (the edit form leaves it blank).
  password: z.preprocess((v) => (v === '' ? undefined : v), passwordSchema.optional()),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userStatusSchema = z.object({ active: z.boolean({ error: 'Indicá el estado.' }) });
export type UserStatusInput = z.infer<typeof userStatusSchema>;

export const listUsersQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  role: roleSchema.optional(),
  active: queryBoolean,
});
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  branchId: string | null;
  branchName: string | null;
  docNumber: string | null;
  phone: string | null;
  active: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}
