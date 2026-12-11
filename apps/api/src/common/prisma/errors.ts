/**
 * Database errors that map to HTTP responses (SPEC §6.2).
 * With the pg driver adapter, Postgres codes can arrive nested (e.g. `cause.originalCode`),
 * so the lookup walks the error object a few levels deep.
 */
const CODE_KEYS = ['code', 'originalCode'] as const;

function hasCode(error: unknown, code: string, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 4) return false;
  const record = error as Record<string, unknown>;
  if (CODE_KEYS.some((k) => record[k] === code)) return true;
  return ['cause', 'meta', 'driverAdapterError'].some((k) => hasCode(record[k], code, depth + 1));
}

/** UNIQUE constraint violation (Prisma P2002 or Postgres 23505). */
export function isUniqueViolation(error: unknown): boolean {
  return hasCode(error, 'P2002') || hasCode(error, '23505');
}

/** Foreign key violation: the row is still referenced (Prisma P2003 or Postgres 23503). */
export function isForeignKeyViolation(error: unknown): boolean {
  return hasCode(error, 'P2003') || hasCode(error, '23503');
}

/** Exclusion constraint violation (Postgres 23P01): e.g. the same seat sold on overlapping segments. */
export function isExclusionViolation(error: unknown): boolean {
  return hasCode(error, '23P01');
}
