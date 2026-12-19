import { z } from 'zod';
import { uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';
import { dateSchema } from './time';
import { type Role } from './auth';

// ─── Codes ────────────────────────────────────────────────────────────────────
// The API stores codes; the web turns them into sentences (SPEC §5, audit_logs).

export const AUDIT_ACTIONS = [
  'CREATED',
  'UPDATED',
  'ACTIVATED',
  'DEACTIVATED',
  'DELETED',
  'STOPS_REPLACED',
  'PATH_UPDATED',
  'TRIPS_GENERATED',
  'ASSIGNED',
  'CANCELLED',
  'STARTED',
  'FINISHED',
  'CASH_PAYMENT',
  'CARD_PAYMENT',
  'PAID',
  'TICKETS_CANCELLED',
  'REFUNDED',
  'RESOLVED',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Table names, as SPEC §5 calls them. */
export const AUDIT_ENTITIES = [
  'users',
  'company_settings',
  'branches',
  'terminals',
  'stops',
  'vehicles',
  'seat_layouts',
  'drivers',
  'lines',
  'routes',
  'schedules',
  'trips',
  'purchases',
  'incidents',
] as const;
export type AuditEntity = (typeof AUDIT_ENTITIES)[number];

/** `{ field: [before, after] }`, only the fields that changed. */
export type AuditDiff = Record<string, [unknown, unknown]>;

/** Snapshot the sentence needs (name, code, line and departure, amounts). */
export type AuditMeta = Record<string, unknown>;

function same(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) {
    return (a instanceof Date ? a.toISOString() : a) === (b instanceof Date ? b.toISOString() : b);
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  if (a === null || b === null || a === undefined || b === undefined) return a === b;
  // Prisma decimals, numeric strings and numbers compare by value ("1500.00" = 1500)
  const na = Number(String(a));
  const nb = Number(String(b));
  if (
    String(a).trim() !== '' &&
    String(b).trim() !== '' &&
    Number.isFinite(na) &&
    Number.isFinite(nb)
  ) {
    return na === nb;
  }
  return String(a) === String(b);
}

function plain(v: unknown): unknown {
  if (v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === 'object' && v !== null && 'toFixed' in v) return String(v); // Prisma Decimal
  return v;
}

/**
 * Fields of `fields` that differ between `before` and `after`, as JSON-friendly values. Returns
 * null when nothing changed. Fields missing in `after` were not part of the update.
 */
export function diffOf<T extends object>(
  before: T,
  after: Partial<T>,
  fields: readonly (keyof T & string)[],
): AuditDiff | null {
  const diff: AuditDiff = {};
  for (const field of fields) {
    if (!(field in after)) continue;
    const a = before[field];
    const b = after[field];
    if (!same(a, b)) diff[field] = [plain(a), plain(b)];
  }
  return Object.keys(diff).length ? diff : null;
}

// ─── API ──────────────────────────────────────────────────────────────────────

/** GET /audit-logs (ADMIN). */
export const listAuditLogsQuerySchema = paginationQuerySchema.extend({
  action: z.enum(AUDIT_ACTIONS).optional(),
  entity: z.enum(AUDIT_ENTITIES).optional(),
  userId: uuidSchema.optional(),
  /** Days in Buenos Aires, both inclusive. */
  from: dateSchema('la fecha desde').optional(),
  to: dateSchema('la fecha hasta').optional(),
});
export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  entity: AuditEntity;
  entityId: string | null;
  diff: AuditDiff | null;
  meta: AuditMeta | null;
  /** null = automatic process */
  user: { id: string; fullName: string; role: Role } | null;
  createdAt: string;
}
