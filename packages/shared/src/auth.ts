import { z } from 'zod';
import { emailSchema, requiredText } from './common';

export const ROLES = ['ADMIN', 'OPERATOR', 'SELLER', 'DRIVER', 'CUSTOMER'] as const;
export const roleSchema = z.enum(ROLES, { error: 'Elegí un rol.' });
export type Role = z.infer<typeof roleSchema>;

/** Roles that use the back office (`/admin`). */
export const BACKOFFICE_ROLES = ['ADMIN', 'OPERATOR', 'SELLER'] as const satisfies Role[];
/** Internal roles (everyone but the customer). */
export const STAFF_ROLES = ['ADMIN', 'OPERATOR', 'SELLER', 'DRIVER'] as const satisfies Role[];

/** Fixed texts (docs/DESIGN.md §7). */
export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  OPERATOR: 'Operaciones',
  SELLER: 'Vendedor',
  DRIVER: 'Conductor',
  CUSTOMER: 'Cliente',
};

export function isBackofficeRole(role: Role): boolean {
  return (BACKOFFICE_ROLES as readonly Role[]).includes(role);
}

export const PASSWORD_MIN = 8;

export const passwordSchema = z
  .string({ error: 'Ingresá una contraseña.' })
  .min(PASSWORD_MIN, `Usá al menos ${PASSWORD_MIN} caracteres.`)
  .max(128, 'Usá como máximo 128 caracteres.');

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: 'Ingresá tu contraseña.' }).min(1, 'Ingresá tu contraseña.'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  fullName: requiredText(150, 'El nombre'),
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const tokenSchema = z.object({
  token: z.string().min(20, 'El enlace no es válido.').max(200, 'El enlace no es válido.'),
});
export type TokenInput = z.infer<typeof tokenSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = tokenSchema.extend({ password: passwordSchema });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

/** The signed in user, as `/auth/me` and the login answer return it. */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  branchId: string | null;
  emailVerified: boolean;
}

export interface AuthSession {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
}

/** Non sensitive cookie with the role, read by the web proxy to redirect (the API still checks). */
export const SESSION_COOKIE = 'bl_session';
