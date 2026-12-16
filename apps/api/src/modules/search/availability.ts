import { type SeatState } from '@boleteria/shared';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';

type Db = Pick<PrismaClient, '$queryRaw'>;

/**
 * Active tickets of a trip whose segment overlaps [from, to) (SPEC §5.5). A hold past its
 * expiry no longer counts, even if the expiration job has not run yet.
 */
const ACTIVE = Prisma.sql`(status = 'CONFIRMED' OR (status = 'HELD' AND hold_expires_at > now()))`;

/** Seats taken on the segment: SOLD when any overlapping ticket is confirmed, else HELD. */
export async function takenSeats(
  db: Db,
  tripId: string,
  from: number,
  to: number,
): Promise<Map<number, Exclude<SeatState, 'FREE'>>> {
  const rows = await db.$queryRaw<{ seat_number: number; sold: boolean }[]>`
    SELECT seat_number, bool_or(status = 'CONFIRMED') AS sold
    FROM tickets
    WHERE trip_id = ${tripId}::uuid
      AND segment && int4range(${from}::int, ${to}::int, '[)')
      AND ${ACTIVE}
    GROUP BY seat_number`;
  return new Map(rows.map((r) => [r.seat_number, r.sold ? 'SOLD' : 'HELD']));
}

export const activeTicketFilter = ACTIVE;
