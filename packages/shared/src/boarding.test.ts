import { describe, expect, it } from 'vitest';
import {
  type ScannedTicket,
  boardingClosedReason,
  canChangeBoarding,
  qrPayloadFrom,
  scanTicketSchema,
  scanVerdict,
  setBoardingSchema,
  ticketCodeFrom,
} from './boarding';

const TRIP = 'trip-1';
const ok: ScannedTicket = {
  status: 'CONFIRMED',
  tripId: TRIP,
  boardingStatus: 'PENDING',
  fromOrder: 1,
};

describe('scanVerdict', () => {
  it('lets a confirmed ticket of the trip board at its stop', () => {
    expect(scanVerdict(ok, TRIP, 1)).toBe('OK');
  });

  it('rejects unknown QRs and unpaid holds', () => {
    expect(scanVerdict(null, TRIP, 1)).toBe('INVALID');
    expect(scanVerdict({ ...ok, status: 'HELD' }, TRIP, 1)).toBe('INVALID');
  });

  it('reports cancelled and expired tickets as cancelled', () => {
    expect(scanVerdict({ ...ok, status: 'CANCELLED' }, TRIP, 1)).toBe('CANCELLED');
    expect(scanVerdict({ ...ok, status: 'EXPIRED' }, TRIP, 1)).toBe('CANCELLED');
  });

  it('checks the trip before the boarding state and the stop', () => {
    expect(scanVerdict({ ...ok, boardingStatus: 'BOARDED' }, 'other', 3)).toBe('WRONG_TRIP');
    expect(scanVerdict({ ...ok, boardingStatus: 'BOARDED' }, TRIP, 3)).toBe('ALREADY_BOARDED');
    expect(scanVerdict({ ...ok, boardingStatus: 'ALIGHTED' }, TRIP, 1)).toBe('ALREADY_BOARDED');
    expect(scanVerdict(ok, TRIP, 2)).toBe('WRONG_STOP');
  });

  it('lets a late no show board again', () => {
    expect(scanVerdict({ ...ok, boardingStatus: 'NO_SHOW' }, TRIP, 1)).toBe('OK');
  });
});

describe('canChangeBoarding', () => {
  it('allows boarding, undo, alighting and no show', () => {
    expect(canChangeBoarding('PENDING', 'BOARDED')).toBe(true);
    expect(canChangeBoarding('BOARDED', 'PENDING')).toBe(true);
    expect(canChangeBoarding('BOARDED', 'ALIGHTED')).toBe(true);
    expect(canChangeBoarding('PENDING', 'NO_SHOW')).toBe(true);
    expect(canChangeBoarding('NO_SHOW', 'BOARDED')).toBe(true);
  });

  it('rejects skipping steps and no-ops', () => {
    expect(canChangeBoarding('PENDING', 'ALIGHTED')).toBe(false);
    expect(canChangeBoarding('ALIGHTED', 'NO_SHOW')).toBe(false);
    expect(canChangeBoarding('BOARDED', 'BOARDED')).toBe(false);
  });
});

describe('boardingClosedReason', () => {
  const trip = {
    status: 'SCHEDULED' as const,
    departureAt: '2026-12-17T10:00:00Z',
    arrivalAt: '2026-12-17T14:00:00Z',
  };

  it('opens 2 hours before the departure and closes 2 hours after the arrival', () => {
    expect(boardingClosedReason(trip, Date.parse('2026-12-17T07:59:59Z'))).toMatch(/abre/);
    expect(boardingClosedReason(trip, Date.parse('2026-12-17T08:00:00Z'))).toBeNull();
    expect(boardingClosedReason(trip, Date.parse('2026-12-17T16:00:00Z'))).toBeNull();
    expect(boardingClosedReason(trip, Date.parse('2026-12-17T16:00:01Z'))).toMatch(/cerró/);
  });

  it('is closed for cancelled and finished trips', () => {
    const now = Date.parse('2026-12-17T10:00:00Z');
    expect(boardingClosedReason({ ...trip, status: 'CANCELLED' }, now)).toMatch(/cancelado/);
    expect(boardingClosedReason({ ...trip, status: 'FINISHED' }, now)).toMatch(/terminó/);
    expect(boardingClosedReason({ ...trip, status: 'IN_PROGRESS' }, now)).toBeNull();
  });

  it('stays open while the trip is in progress, however late', () => {
    const late = Date.parse('2026-12-18T10:00:00Z');
    expect(boardingClosedReason({ ...trip, status: 'IN_PROGRESS' }, late)).toBeNull();
    expect(boardingClosedReason(trip, late)).toMatch(/cerró/);
  });
});

describe('qrPayloadFrom', () => {
  const payload = '0b8a7f8e-2c1d-4e5f-9a0b-1c2d3e4f5a6b.n0nce_-x.s1gn-_';

  it('takes the payload from the verification URL or alone', () => {
    expect(qrPayloadFrom(`https://boleteria.test/verificar/${payload}`)).toBe(payload);
    expect(qrPayloadFrom(`https://boleteria.test/verificar/${payload}/?x=1#a`)).toBe(payload);
    expect(qrPayloadFrom(`  ${payload}\n`)).toBe(payload);
  });

  it('rejects text that cannot be a payload', () => {
    expect(qrPayloadFrom('')).toBeNull();
    expect(qrPayloadFrom('hola mundo')).toBeNull();
    expect(qrPayloadFrom('https://x.test/%E0%A4%A')).toBeNull();
  });
});

describe('schemas', () => {
  it('coerces the stop order and requires the QR', () => {
    expect(scanTicketSchema.parse({ qr: ' abc ', stopOrder: '2' })).toEqual({
      qr: 'abc',
      stopOrder: 2,
    });
    expect(scanTicketSchema.safeParse({ qr: '', stopOrder: 1 }).success).toBe(false);
    expect(scanTicketSchema.safeParse({ qr: 'a', stopOrder: 0 }).success).toBe(false);
  });

  it('accepts every boarding state', () => {
    expect(setBoardingSchema.parse({ status: 'PENDING' })).toEqual({ status: 'PENDING' });
    expect(setBoardingSchema.safeParse({ status: 'GONE' }).success).toBe(false);
  });
});

describe('ticketCodeFrom', () => {
  it('normalizes a ticket code typed by hand', () => {
    expect(ticketCodeFrom('TK-CYVW4Z')).toBe('TK-CYVW4Z');
    expect(ticketCodeFrom(' tk-cyvw4z ')).toBe('TK-CYVW4Z');
    expect(ticketCodeFrom('TKCYVW4Z')).toBe('TK-CYVW4Z');
    expect(ticketCodeFrom('tk cyvw 4z')).toBe('TK-CYVW4Z');
    expect(ticketCodeFrom('cyvw4z')).toBe('TK-CYVW4Z');
  });

  it('leaves QR links and other text alone', () => {
    expect(ticketCodeFrom('https://boleteria.test/verificar/a.b.c')).toBeNull();
    expect(ticketCodeFrom('BL-CYVW4Z')).toBeNull();
    expect(ticketCodeFrom('TK-CYVW4')).toBeNull();
    expect(ticketCodeFrom('')).toBeNull();
  });
});
