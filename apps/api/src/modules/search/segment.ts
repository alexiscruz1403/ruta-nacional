import { type SegmentStop } from '@boleteria/shared';
import { type Prisma } from '../../generated/prisma/client';
import { addMinutes } from '../trips/trip-rules';

export type RouteStopRow = Prisma.RouteStopGetPayload<{ include: { stop: true } }>;

/** Stops of a trip with their estimated times (departure + minutes, plus the dwell). */
export function toSegmentStops(departureAt: Date, stops: readonly RouteStopRow[]): SegmentStop[] {
  return stops.map((rs) => {
    const arrivalAt = addMinutes(departureAt, rs.minutesFromStart);
    return {
      stopId: rs.stopId,
      name: rs.stop.name,
      city: rs.stop.city,
      stopOrder: rs.stopOrder,
      isTerminal: rs.stop.terminalId !== null,
      arrivalAt: arrivalAt.toISOString(),
      departureAt: addMinutes(arrivalAt, rs.dwellMinutes).toISOString(),
      boardingAllowed: rs.boardingAllowed,
      alightingAllowed: rs.alightingAllowed,
      fareFromStart: rs.fareFromStart.toFixed(2),
    };
  });
}
