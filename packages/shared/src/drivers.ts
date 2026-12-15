import { z } from 'zod';
import { passwordSchema } from './auth';
import { emailSchema, optionalText, queryBoolean, requiredText } from './common';
import { paginationQuerySchema } from './pagination';

export const TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** Calendar day (YYYY-MM-DD) in Argentina for an instant. */
export function dateInBuenosAires(at: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(at);
}

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Licenses that expire within this many days are flagged (docs/DESIGN.md §6.2). */
export const LICENSE_WARNING_DAYS = 60;

export const LICENSE_STATUSES = ['ok', 'expiring', 'expired', 'missing'] as const;
export type LicenseStatus = (typeof LICENSE_STATUSES)[number];

/** A license is valid through its expiry day. */
export function licenseStatus(expiresAt: string | null, today: string): LicenseStatus {
  if (!expiresAt) return 'missing';
  const days = daysBetween(today, expiresAt);
  if (days < 0) return 'expired';
  if (days < LICENSE_WARNING_DAYS) return 'expiring';
  return 'ok';
}

export const dateSchema = (label: string) =>
  z.iso.date({ error: `Ingresá ${label} con el formato AAAA-MM-DD.` });

export const driverProfileSchema = z.object({
  licenseNumber: requiredText(30, 'El número de licencia'),
  licenseCategory: optionalText(20),
  licenseExpiresAt: dateSchema('el vencimiento'),
});
export type DriverProfileInput = z.infer<typeof driverProfileSchema>;

export const createDriverSchema = driverProfileSchema.extend({
  fullName: requiredText(150, 'El nombre'),
  email: emailSchema,
  password: passwordSchema,
  docNumber: optionalText(20),
  phone: optionalText(30),
});
export type CreateDriverInput = z.infer<typeof createDriverSchema>;

export const listDriversQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  active: queryBoolean,
  license: z.enum(['expired', 'expiring', 'missing']).optional(),
});
export type ListDriversQuery = z.infer<typeof listDriversQuerySchema>;

export interface DriverProfile {
  licenseNumber: string;
  licenseCategory: string | null;
  licenseExpiresAt: string;
}

export interface Driver {
  id: string;
  fullName: string;
  email: string;
  docNumber: string | null;
  phone: string | null;
  active: boolean;
  profile: DriverProfile | null;
  licenseStatus: LicenseStatus;
}

export interface DriversList {
  data: Driver[];
  meta: { page: number; limit: number; total: number };
  /** Active drivers with an expired license, for the warning above the list. */
  expiredCount: number;
}
