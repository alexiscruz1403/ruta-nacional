import { randomInt } from 'node:crypto';
import { type RequestUser } from '../../common/auth/auth-user';
import { safeEqual } from '../../common/signing';
import { hashToken } from '../auth/tokens';

/** Without 0/O, 1/I/L: readable on a phone and over the counter. */
const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;

/** `BL-7K3Q9X` for purchases, `TK-4Q8Z2M` for tickets (SPEC §5.2). */
export function generateCode(prefix: 'BL' | 'TK'): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${prefix}-${code}`;
}

export const PURCHASE_CODE = /^BL-[2-9A-Z]{6}$/;

export interface SegmentStopRow {
  stopId: string;
  stopOrder: number;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export type SegmentCheck<T extends SegmentStopRow> =
  { ok: true; from: T; to: T } | { ok: false; path: 'fromStopId' | 'toStopId'; message: string };

/** The boarding stop comes before the alighting one and both allow it. */
export function checkSegment<T extends SegmentStopRow>(
  stops: readonly T[],
  fromStopId: string,
  toStopId: string,
): SegmentCheck<T> {
  const from = stops.find((s) => s.stopId === fromStopId);
  if (!from) return { ok: false, path: 'fromStopId', message: 'El viaje no pasa por esa parada.' };
  if (!from.boardingAllowed) {
    return { ok: false, path: 'fromStopId', message: 'En esa parada no se puede subir.' };
  }
  const to = stops.find((s) => s.stopId === toStopId);
  if (!to) return { ok: false, path: 'toStopId', message: 'El viaje no pasa por esa parada.' };
  if (to.stopOrder <= from.stopOrder) {
    return {
      ok: false,
      path: 'toStopId',
      message: 'La bajada tiene que ser después de la subida.',
    };
  }
  if (!to.alightingAllowed) {
    return { ok: false, path: 'toStopId', message: 'En esa parada no se puede bajar.' };
  }
  return { ok: true, from, to };
}

/** "el asiento 16" / "los asientos 3 y 4" / "los asientos 3, 4 y 7". */
export function describeSeats(seats: readonly number[]): string {
  const sorted = [...seats].sort((a, b) => a - b);
  if (sorted.length === 1) return `el asiento ${sorted[0]}`;
  return `los asientos ${sorted.slice(0, -1).join(', ')} y ${sorted.at(-1)}`;
}

export interface PurchaseOwnership {
  accessTokenHash: string | null;
  userId: string | null;
  branchId: string | null;
}

export interface Actor {
  /** Token from the purchase cookie: the checkout's random token or the email link's signature. */
  token?: string;
  user?: RequestUser;
  /** Branch of a signed in seller. */
  branchId?: string | null;
}

/**
 * Who can see or change a purchase (SPEC §4): the holder of its token, the customer who owns
 * it, a seller of its branch and admins; operations only read.
 */
export function canAccess(
  p: PurchaseOwnership,
  actor: Actor,
  mode: 'read' | 'write',
  /** The actor's token is the purchase's signed email link. */
  linkToken = false,
): boolean {
  if (linkToken) return true;
  if (actor.token && p.accessTokenHash && sameHash(hashToken(actor.token), p.accessTokenHash)) {
    return true;
  }
  const user = actor.user;
  if (!user) return false;
  // Online purchases of the account, whatever its role (they have no branch).
  if (p.userId === user.id) return true;
  switch (user.role) {
    case 'ADMIN':
      return true;
    case 'OPERATOR':
      return mode === 'read';
    case 'SELLER':
      return p.branchId !== null && p.branchId === actor.branchId;
    case 'CUSTOMER':
      return p.userId === user.id;
    default:
      return false;
  }
}

function sameHash(a: string, b: string): boolean {
  return safeEqual(a, b);
}

/** Staff that can sell at the box office, cancel and see purchases of others (SPEC §4). */
export function isStaff(actor: Actor): boolean {
  const role = actor.user?.role;
  return role === 'ADMIN' || role === 'OPERATOR' || role === 'SELLER';
}
