import { type TripPassenger } from '@boleteria/shared';

export type PassengerTab = 'up' | 'down' | 'board';

export function passengerName(p: Pick<TripPassenger, 'firstName' | 'lastName'>): string {
  return [p.firstName, p.lastName].filter(Boolean).join(' ') || 'Sin nombre';
}

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Who gets on and off at the stop and who is on board now (docs/DESIGN.md §6.3). */
export function tabCounts(passengers: readonly TripPassenger[], stopOrder: number) {
  return {
    up: passengers.filter((p) => p.fromOrder === stopOrder).length,
    down: passengers.filter((p) => p.toOrder === stopOrder).length,
    board: passengers.filter((p) => p.boardingStatus === 'BOARDED').length,
  };
}

/**
 * Rows of a tab, by seat. The search matches the seat number exactly, the name without accents
 * or the document number.
 */
export function filterPassengers(
  passengers: readonly TripPassenger[],
  { tab, stopOrder, query }: { tab: PassengerTab; stopOrder: number; query: string },
): TripPassenger[] {
  const inTab = passengers.filter((p) =>
    tab === 'up'
      ? p.fromOrder === stopOrder
      : tab === 'down'
        ? p.toOrder === stopOrder
        : p.boardingStatus === 'BOARDED',
  );
  const q = fold(query.trim());
  const found = q
    ? inTab.filter(
        (p) =>
          String(p.seatNumber) === q ||
          fold(passengerName(p)).includes(q) ||
          (p.docNumber ?? '').includes(q),
      )
    : inTab;
  return [...found].sort((a, b) => a.seatNumber - b.seatNumber);
}
