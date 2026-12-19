import { type TripPassenger } from '@boleteria/shared';
import { filterPassengers, passengerName, tabCounts } from './passenger-filter';

const pax = (seat: number, over: Partial<TripPassenger> = {}): TripPassenger => ({
  ticketId: `t-${seat}`,
  code: `TK-${seat}`,
  purchaseCode: 'BL-ABC123',
  seatNumber: seat,
  firstName: 'Ana',
  lastName: 'Pérez',
  docType: 'DNI',
  docNumber: `3000000${seat}`,
  fromOrder: 1,
  toOrder: 3,
  origin: 'Retiro',
  destination: 'Córdoba',
  boardingStatus: 'PENDING',
  boardedAt: null,
  boardedStopOrder: null,
  alightedAt: null,
  ...over,
});

const list = [
  pax(12),
  pax(3, { firstName: 'José', lastName: 'Gómez', fromOrder: 2 }),
  pax(7, { toOrder: 2, boardingStatus: 'BOARDED' }),
];

describe('passenger lists', () => {
  it('splits who gets on, who gets off and who is on board', () => {
    expect(tabCounts(list, 1)).toEqual({ up: 2, down: 0, board: 1 });
    expect(tabCounts(list, 2)).toEqual({ up: 1, down: 1, board: 1 });
    const up = filterPassengers(list, { tab: 'up', stopOrder: 1, query: '' });
    expect(up.map((p) => p.seatNumber)).toEqual([7, 12]);
  });

  it('searches by exact seat, name without accents and document', () => {
    const search = (query: string) =>
      filterPassengers(list, { tab: 'up', stopOrder: 2, query }).map((p) => p.seatNumber);
    expect(search('3')).toEqual([3]);
    expect(search('jose gomez')).toEqual([3]);
    expect(search('30000003')).toEqual([3]);
    expect(search('ana')).toEqual([]);
  });

  it('names passengers without data', () => {
    expect(passengerName({ firstName: null, lastName: null })).toBe('Sin nombre');
  });
});
