import { type PrismaClient } from '../../generated/prisma/client';

type Db = Pick<PrismaClient, '$queryRaw' | '$executeRaw'>;

export interface ReleasedSeat {
  trip_id: string;
  seat_number: number;
  from_order: number;
  to_order: number;
}

/**
 * Holds past their expiry become EXPIRED, and so do their purchases still waiting for the
 * payment. Runs every minute (HoldExpirationJob) and at the start of every new hold of a trip,
 * in case the job has not run yet (SPEC §5.4).
 */
export async function expireHolds(db: Db, tripId?: string): Promise<ReleasedSeat[]> {
  const released = tripId
    ? await db.$queryRaw<ReleasedSeat[]>`
        UPDATE tickets SET status = 'EXPIRED', updated_at = now()
        WHERE trip_id = ${tripId}::uuid AND status = 'HELD' AND hold_expires_at <= now()
        RETURNING trip_id, seat_number, from_order::int, to_order::int`
    : await db.$queryRaw<ReleasedSeat[]>`
        UPDATE tickets SET status = 'EXPIRED', updated_at = now()
        WHERE status = 'HELD' AND hold_expires_at <= now()
        RETURNING trip_id, seat_number, from_order::int, to_order::int`;
  await db.$executeRaw`
    UPDATE purchases SET status = 'EXPIRED', updated_at = now()
    WHERE status = 'PENDING_PAYMENT' AND expires_at <= now()`;
  return released;
}

/** Events for the seat map (the Socket.IO gateway subscribes in stage 7). */
export const SEAT_HELD = 'seat.held';
export const SEAT_RELEASED = 'seat.released';

export interface SeatEvent {
  tripId: string;
  seats: number[];
  segment: [number, number];
}

/** One event per trip and segment. */
export function groupReleased(rows: readonly ReleasedSeat[]): SeatEvent[] {
  const map = new Map<string, SeatEvent>();
  for (const r of rows) {
    const key = `${r.trip_id}:${r.from_order}:${r.to_order}`;
    const event = map.get(key) ?? {
      tripId: r.trip_id,
      seats: [],
      segment: [r.from_order, r.to_order] as [number, number],
    };
    event.seats.push(r.seat_number);
    map.set(key, event);
  }
  return [...map.values()];
}
