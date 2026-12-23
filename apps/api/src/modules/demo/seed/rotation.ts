/**
 * Buses and drivers of a line, so that no trip is left without them: whoever arrives at an end
 * rests and takes a later trip back from there. A new one joins only when nobody is available.
 */
export interface RotationTrip {
  /** End of the line it leaves from. */
  from: 'A' | 'B';
  departureAt: Date;
  arrivalAt: Date;
}

/** Index of the unit of each trip, in the order given. */
export function rotate(
  trips: readonly RotationTrip[],
  restMinutes: number,
): { units: number[]; count: number } {
  const pool: { at: 'A' | 'B'; freeAt: number }[] = [];
  const units = new Array<number>(trips.length);
  const order = trips.map((_, i) => i);
  order.sort((a, b) => +trips[a]!.departureAt - +trips[b]!.departureAt || a - b);
  for (const i of order) {
    const trip = trips[i]!;
    let unit = -1;
    // The one that has waited the longest goes first, so the work is spread.
    pool.forEach((u, n) => {
      if (u.at !== trip.from || u.freeAt > +trip.departureAt) return;
      if (unit < 0 || u.freeAt < pool[unit]!.freeAt) unit = n;
    });
    if (unit < 0) unit = pool.push({ at: trip.from, freeAt: 0 }) - 1;
    pool[unit] = {
      at: trip.from === 'A' ? 'B' : 'A',
      freeAt: +trip.arrivalAt + restMinutes * 60_000,
    };
    units[i] = unit;
  }
  return { units, count: pool.length };
}
