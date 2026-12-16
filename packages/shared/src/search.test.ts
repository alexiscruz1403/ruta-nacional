import { describe, expect, it } from 'vitest';
import {
  type PickStop,
  multiplyPrice,
  nextPick,
  searchTripsQuerySchema,
  seatsLeft,
  segmentPrice,
  serviceOf,
} from './search';

const A = '0d6f3a9e-8a2b-4c1d-9e7f-1a2b3c4d5e6f';
const B = '1d6f3a9e-8a2b-4c1d-9e7f-1a2b3c4d5e6f';

describe('searchTripsQuerySchema', () => {
  it('defaults to one passenger', () => {
    const q = searchTripsQuerySchema.parse({ origin: A, destination: B, date: '2026-12-20' });
    expect(q.passengers).toBe(1);
  });

  it('rejects the same stop as origin and destination', () => {
    const r = searchTripsQuerySchema.safeParse({ origin: A, destination: A, date: '2026-12-20' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['destination']);
  });

  it('caps the passengers', () => {
    const r = searchTripsQuerySchema.safeParse({
      origin: A,
      destination: B,
      date: '2026-12-20',
      passengers: '6',
    });
    expect(r.success).toBe(false);
  });
});

describe('prices', () => {
  it('subtracts fares in cents', () => {
    expect(segmentPrice('24500.10', '52300.30')).toBe('27800.20');
    expect(segmentPrice(0.1, 0.3)).toBe('0.20');
  });

  it('multiplies in cents', () => {
    expect(multiplyPrice('0.10', 3)).toBe('0.30');
    expect(multiplyPrice('27800.20', 2)).toBe('55600.40');
  });
});

describe('seatsLeft', () => {
  it.each([
    [0, 1, 'none', 'Agotado'],
    [2, 3, 'short', 'Solo 2'],
    [1, 1, 'few', 'último'],
    [5, 2, 'few', 'últimos'],
    [18, 2, 'many', 'libres'],
  ])('%i free for %i passengers', (free, pax, kind, text) => {
    expect(seatsLeft(free, pax)).toEqual({ kind, text });
  });
});

describe('serviceOf', () => {
  it('reads the layout', () => {
    expect(serviceOf(['CAMA', 'CAMA', 'CAMA'])).toBe('CAMA');
    expect(serviceOf(['SEMI_CAMA', 'SEMI_CAMA', 'ESPECIAL'])).toBe('SEMI_CAMA');
    expect(serviceOf(['CAMA', 'SEMI_CAMA'])).toBe('MIXED');
  });
});

describe('nextPick', () => {
  const stops: PickStop[] = [1, 2, 3, 4, 5].map((o) => ({
    stopOrder: o,
    boardingAllowed: o !== 5,
    alightingAllowed: o !== 1 && o !== 3,
  }));

  it('sets the boarding stop, then the alighting stop', () => {
    const a = nextPick({ from: 1, to: 5, next: 'from' }, 2, stops);
    expect(a).toEqual({ from: 2, to: 5, next: 'to' });
    expect(nextPick(a!, 4, stops)).toEqual({ from: 2, to: 4, next: 'from' });
  });

  it('touching an earlier stop moves the boarding stop again', () => {
    expect(nextPick({ from: 2, to: 4, next: 'to' }, 1, stops)).toEqual({
      from: 1,
      to: 4,
      next: 'to',
    });
  });

  it('moves the alighting stop past a new boarding stop', () => {
    expect(nextPick({ from: 1, to: 2, next: 'from' }, 3, stops)).toEqual({
      from: 3,
      to: 4,
      next: 'to',
    });
  });

  it('ignores stops where you cannot board or alight', () => {
    expect(nextPick({ from: 1, to: 2, next: 'from' }, 5, stops)).toBeNull();
    expect(nextPick({ from: 1, to: 2, next: 'to' }, 3, stops)).toBeNull();
  });
});
