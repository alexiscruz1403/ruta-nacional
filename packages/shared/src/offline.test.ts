import { describe, expect, it } from 'vitest';
import { type TripPassenger, type TripPassengers } from './boarding';
import { offlineScan, simulateBoarding, simulateControl, simulateNoShow } from './offline';
import { buildTimeline, occurredAtError } from './trip-control';

const at = (hhmm: string) => new Date(`2026-12-20T${hhmm}:00-03:00`);
const stop = (order: number, arrive: string, leave = arrive) => ({
  routeStopId: `rs${order}`,
  stopOrder: order,
  name: `Parada ${order}`,
  city: `Ciudad ${order}`,
  scheduledArrival: at(arrive),
  scheduledDeparture: at(leave),
  actualArrival: null,
  actualDeparture: null,
  skipped: false,
});
const scheduled = buildTimeline(
  { id: 't1', status: 'SCHEDULED', actualDepartureAt: null, actualArrivalAt: null },
  [stop(1, '08:00'), stop(2, '09:00', '09:05'), stop(3, '10:00'), stop(4, '11:00')],
  at('07:50'),
);

const passenger = (code: string, fromOrder: number, extra: Partial<TripPassenger> = {}) =>
  ({
    ticketId: `00000000-0000-4000-8000-00000000000${code.at(-1)}`,
    code,
    purchaseCode: 'BL-1',
    seatNumber: Number(code.at(-1)),
    firstName: 'Ana',
    lastName: 'Paz',
    docType: 'DNI',
    docNumber: '1',
    fromOrder,
    toOrder: 4,
    origin: `Parada ${fromOrder}`,
    destination: 'Parada 4',
    boardingStatus: 'PENDING',
    boardedAt: null,
    boardedStopOrder: null,
    alightedAt: null,
    ...extra,
  }) satisfies TripPassenger;

const list: TripPassengers = {
  tripId: 't1',
  lineCode: 'L1',
  status: 'IN_PROGRESS',
  departureAt: at('08:00').toISOString(),
  arrivalAt: at('11:00').toISOString(),
  capacity: 44,
  currentStopOrder: 1,
  closedReason: null,
  stops: [1, 2, 3, 4].map((o) => ({
    stopOrder: o,
    name: `Parada ${o}`,
    city: `Ciudad ${o}`,
    arrivalAt: '',
    departureAt: '',
    boarding: 0,
    alighting: 0,
  })),
  passengers: [passenger('TK-AAAAA1', 1), passenger('TK-AAAAA2', 2)],
  counts: { sold: 2, pending: 2, boarded: 0, alighted: 0, noShow: 0 },
};

describe('simulateControl', () => {
  it('walks the trip like the API: start, arrive skipping a stop, depart, finish', () => {
    const started = simulateControl(scheduled, { kind: 'start' }, at('08:02'));
    expect(started).toMatchObject({ status: 'IN_PROGRESS', currentStopOrder: 1, atStop: false });
    expect(started.next).toEqual({ kind: 'arrive', stopOrder: 2 });

    const arrived = simulateControl(started, { kind: 'arrive', routeStopId: 'rs3' }, at('10:10'));
    expect(arrived.stops[1]!.skipped).toBe(true);
    expect(arrived).toMatchObject({ currentStopOrder: 3, atStop: true, delayMinutes: 10 });
    expect(arrived.next).toEqual({ kind: 'depart', stopOrder: 3 });

    const left = simulateControl(arrived, { kind: 'depart', routeStopId: 'rs3' }, at('10:15'));
    expect(left.next).toEqual({ kind: 'arrive', stopOrder: 4 });

    const end = simulateControl(left, { kind: 'arrive', routeStopId: 'rs4' }, at('11:20'));
    expect(end.actualArrivalAt).toBe(at('11:20').toISOString());
    expect(end.next).toEqual({ kind: 'finish' });
    const finished = simulateControl(end, { kind: 'finish' }, at('11:25'));
    expect(finished).toMatchObject({
      status: 'FINISHED',
      actualArrivalAt: at('11:20').toISOString(),
    });
  });
});

describe('passenger simulation', () => {
  it('boards, undoes and counts', () => {
    const on = simulateBoarding(list, { code: 'TK-AAAAA1', status: 'BOARDED' }, at('08:01'));
    expect(on.passengers[0]).toMatchObject({ boardingStatus: 'BOARDED', boardedStopOrder: 1 });
    expect(on.counts).toMatchObject({ pending: 1, boarded: 1 });
    const undo = simulateBoarding(on, { code: 'TK-AAAAA1', status: 'PENDING' }, at('08:02'));
    expect(undo.passengers[0]).toMatchObject({ boardingStatus: 'PENDING', boardedAt: null });
  });

  it('marks the pending ones of the stop as no show when leaving it', () => {
    expect(simulateNoShow(list, 1).counts).toMatchObject({ pending: 1, noShow: 1 });
    expect(simulateNoShow(list, null).counts).toMatchObject({ pending: 0, noShow: 2 });
  });
});

describe('offlineScan', () => {
  const qr = (id: string) => `https://boleteria.example/verificar/${id}.nonce.sig`;

  it('finds the ticket by the id in the QR or by the typed code', () => {
    const ok = offlineScan(list, qr(list.passengers[0]!.ticketId), 1, at('08:00'));
    expect(ok.result).toBe('OK');
    expect(ok.ticket).toMatchObject({ code: 'TK-AAAAA1', trip: { lineCode: 'L1' } });
    expect(offlineScan(list, 'aaaaa2', 1, at('08:00')).result).toBe('WRONG_STOP');
  });

  it('cannot tell a forged QR from one of another trip: both are not in the list', () => {
    expect(offlineScan(list, qr('00000000-0000-4000-8000-000000000009'), 1, at('08:00'))).toEqual({
      result: 'INVALID',
      scannedAt: at('08:00').toISOString(),
      ticket: null,
    });
  });
});

describe('occurredAtError', () => {
  it('takes past times in the window and rejects the future and before boarding', () => {
    const now = at('09:00');
    expect(occurredAtError(at('08:30'), at('06:00'), now)).toBeNull();
    expect(occurredAtError(new Date(+now + 30_000), at('06:00'), now)).toBeNull();
    expect(occurredAtError(at('09:05'), at('06:00'), now)).toMatch(/futuro/);
    expect(occurredAtError(at('05:00'), at('06:00'), now)).toMatch(/anterior/);
  });
});
