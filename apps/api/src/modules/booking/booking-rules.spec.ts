import { describe, expect, it } from 'vitest';
import { hashToken } from '../auth/tokens';
import {
  PURCHASE_CODE,
  canAccess,
  checkSegment,
  describeSeats,
  generateCode,
} from './booking-rules';
import { groupReleased } from './holds';

describe('generateCode', () => {
  it('builds readable codes', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateCode('BL');
      expect(code).toMatch(PURCHASE_CODE);
      expect(code.slice(3)).not.toMatch(/[01OIL]/);
    }
    expect(generateCode('TK')).toMatch(/^TK-[2-9A-Z]{6}$/);
  });
});

describe('checkSegment', () => {
  const stops = [
    { stopId: 'a', stopOrder: 1, boardingAllowed: true, alightingAllowed: false },
    { stopId: 'b', stopOrder: 2, boardingAllowed: true, alightingAllowed: true },
    { stopId: 'c', stopOrder: 3, boardingAllowed: false, alightingAllowed: true },
  ];

  it('accepts a forward segment', () => {
    const r = checkSegment(stops, 'a', 'c');
    expect(r.ok && [r.from.stopOrder, r.to.stopOrder]).toEqual([1, 3]);
  });

  it.each([
    ['x', 'c', 'fromStopId', 'El viaje no pasa por esa parada.'],
    ['c', 'b', 'fromStopId', 'En esa parada no se puede subir.'],
    ['b', 'a', 'toStopId', 'La bajada tiene que ser después de la subida.'],
    ['b', 'b', 'toStopId', 'La bajada tiene que ser después de la subida.'],
  ])('rejects %s → %s', (from, to, path, message) => {
    expect(checkSegment(stops, from, to)).toEqual({ ok: false, path, message });
  });
});

describe('describeSeats', () => {
  it('lists seats in order', () => {
    expect(describeSeats([16])).toBe('el asiento 16');
    expect(describeSeats([4, 3])).toBe('los asientos 3 y 4');
    expect(describeSeats([7, 3, 4])).toBe('los asientos 3, 4 y 7');
  });
});

describe('canAccess', () => {
  const purchase = { accessTokenHash: hashToken('secret'), userId: 'u1', branchId: 'b1' };

  it('lets the token holder in', () => {
    expect(canAccess(purchase, { token: 'secret' }, 'write')).toBe(true);
    expect(canAccess(purchase, { token: 'other' }, 'read')).toBe(false);
    expect(canAccess(purchase, {}, 'read')).toBe(false);
  });

  it('checks own purchases and branches', () => {
    expect(canAccess(purchase, { user: { id: 'u1', role: 'CUSTOMER' } }, 'write')).toBe(true);
    expect(canAccess(purchase, { user: { id: 'u2', role: 'CUSTOMER' } }, 'read')).toBe(false);
    expect(
      canAccess(purchase, { user: { id: 's', role: 'SELLER' }, branchId: 'b1' }, 'write'),
    ).toBe(true);
    expect(canAccess(purchase, { user: { id: 's', role: 'SELLER' }, branchId: 'b2' }, 'read')).toBe(
      false,
    );
    expect(canAccess(purchase, { user: { id: 'a', role: 'ADMIN' } }, 'write')).toBe(true);
    expect(canAccess(purchase, { user: { id: 'o', role: 'OPERATOR' } }, 'read')).toBe(true);
    expect(canAccess(purchase, { user: { id: 'o', role: 'OPERATOR' } }, 'write')).toBe(false);
    expect(canAccess(purchase, { user: { id: 'd', role: 'DRIVER' } }, 'read')).toBe(false);
  });

  it('lets staff in to their own online purchases, which have no branch', () => {
    const own = { accessTokenHash: null, userId: 's', branchId: null };
    expect(canAccess(own, { user: { id: 's', role: 'SELLER' }, branchId: 'b1' }, 'write')).toBe(
      true,
    );
    expect(canAccess(own, { user: { id: 'o', role: 'OPERATOR' } }, 'write')).toBe(false);
    expect(canAccess(own, { user: { id: 's', role: 'DRIVER' } }, 'write')).toBe(true);
  });
});

describe('groupReleased', () => {
  it('groups seats by trip and segment', () => {
    const events = groupReleased([
      { trip_id: 't', seat_number: 1, from_order: 1, to_order: 3 },
      { trip_id: 't', seat_number: 2, from_order: 1, to_order: 3 },
      { trip_id: 't', seat_number: 5, from_order: 2, to_order: 3 },
    ]);
    expect(events).toEqual([
      { tripId: 't', seats: [1, 2], segment: [1, 3] },
      { tripId: 't', seats: [5], segment: [2, 3] },
    ]);
  });
});
