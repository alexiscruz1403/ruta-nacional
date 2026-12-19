import {
  type BoardingCounts,
  type BoardingStatus,
  type ScanResponse,
  type TripPassenger,
  type TripPassengers,
  qrPayloadFrom,
  scanVerdict,
  ticketCodeFrom,
} from './boarding';
import { type TripStatus } from './trips';
import { type TripTimeline, buildTimeline } from './trip-control';

/**
 * What the driver's app does while it has no signal (SPEC §7, Etapa 9): the same rules as the
 * API, applied to the cached data, so the screens move on. The queue sends the real actions
 * once the signal is back, and the API answer replaces these guesses.
 */

export type ControlKind =
  | { kind: 'start' }
  | { kind: 'arrive'; routeStopId: string }
  | { kind: 'depart'; routeStopId: string }
  | { kind: 'finish' };

/** The timeline after a start, arrival, departure or finish made at `at`. */
export function simulateControl(t: TripTimeline, action: ControlKind, at: Date): TripTimeline {
  let status: TripStatus = t.status;
  let actualDepartureAt = t.actualDepartureAt ? new Date(t.actualDepartureAt) : null;
  let actualArrivalAt = t.actualArrivalAt ? new Date(t.actualArrivalAt) : null;
  const stops = t.stops.map((s) => ({
    routeStopId: s.routeStopId,
    stopOrder: s.stopOrder,
    name: s.name,
    city: s.city,
    scheduledArrival: new Date(s.scheduledArrival),
    scheduledDeparture: new Date(s.scheduledDeparture),
    actualArrival: s.actualArrival ? new Date(s.actualArrival) : null,
    actualDeparture: s.actualDeparture ? new Date(s.actualDeparture) : null,
    skipped: s.skipped,
  }));
  const current = t.currentStopOrder;

  if (action.kind === 'start') {
    status = 'IN_PROGRESS';
    actualDepartureAt = at;
    const first = stops[0];
    if (first) {
      first.actualArrival = at;
      first.actualDeparture = at;
    }
  } else if (action.kind === 'finish') {
    status = 'FINISHED';
    actualArrivalAt ??= at;
  } else {
    const target = stops.find((s) => s.routeStopId === action.routeStopId);
    if (target && action.kind === 'arrive') {
      for (const s of stops) {
        if (s.stopOrder > (current ?? 0) && s.stopOrder < target.stopOrder) s.skipped = true;
      }
      target.actualArrival = at;
      if (target === stops.at(-1)) actualArrivalAt = at;
    } else if (target) {
      target.actualDeparture = at;
    }
  }
  return buildTimeline({ id: t.tripId, status, actualDepartureAt, actualArrivalAt }, stops, at);
}

function countsOf(passengers: readonly TripPassenger[]): BoardingCounts {
  const by = (s: BoardingStatus) => passengers.filter((p) => p.boardingStatus === s).length;
  return {
    sold: passengers.length,
    pending: by('PENDING'),
    boarded: by('BOARDED'),
    alighted: by('ALIGHTED'),
    noShow: by('NO_SHOW'),
  };
}

/** The passenger list after a boarding change made at `at`. */
export function simulateBoarding(
  data: TripPassengers,
  change: { code: string; status: BoardingStatus; stopOrder?: number },
  at: Date,
): TripPassengers {
  const iso = at.toISOString();
  const passengers = data.passengers.map((p): TripPassenger => {
    if (p.code !== change.code) return p;
    const to = change.status;
    if (to === 'PENDING') {
      return {
        ...p,
        boardingStatus: to,
        boardedAt: null,
        boardedStopOrder: null,
        alightedAt: null,
      };
    }
    if (to === 'ALIGHTED') return { ...p, boardingStatus: to, alightedAt: iso };
    if (to === 'NO_SHOW') return { ...p, boardingStatus: to };
    if (p.boardingStatus === 'ALIGHTED') return { ...p, boardingStatus: to, alightedAt: null };
    return {
      ...p,
      boardingStatus: to,
      boardedAt: iso,
      boardedStopOrder: change.stopOrder ?? p.fromOrder,
      alightedAt: null,
    };
  });
  return { ...data, passengers, counts: countsOf(passengers) };
}

/**
 * Leaving a stop (or finishing, with `stopOrder` null) turns who was still pending there into
 * "No se presentó", as the API does.
 */
export function simulateNoShow(data: TripPassengers, stopOrder: number | null): TripPassengers {
  const passengers = data.passengers.map((p) =>
    p.boardingStatus === 'PENDING' && (stopOrder === null || p.fromOrder === stopOrder)
      ? { ...p, boardingStatus: 'NO_SHOW' as const }
      : p,
  );
  return { ...data, passengers, counts: countsOf(passengers) };
}

/**
 * Provisional verdict of a QR read without signal: the ticket is looked up in the trip's cached
 * list by the id the QR carries (or by the code typed by hand). The signature cannot be checked
 * here; the API checks it when the boarding is sent.
 */
export function offlineScan(
  data: TripPassengers,
  text: string,
  stopOrder: number,
  at: Date,
): ScanResponse {
  const code = ticketCodeFrom(text);
  const payload = code ? null : qrPayloadFrom(text);
  const ticketId = payload?.split('.')[0] ?? null;
  const p = data.passengers.find((x) => (code ? x.code === code : x.ticketId === ticketId));
  const scannedAt = at.toISOString();
  if (!p) return { result: 'INVALID', scannedAt, ticket: null };
  const result = scanVerdict(
    {
      status: 'CONFIRMED',
      tripId: data.tripId,
      boardingStatus: p.boardingStatus,
      fromOrder: p.fromOrder,
    },
    data.tripId,
    stopOrder,
  );
  const boardedStop = data.stops.find((s) => s.stopOrder === p.boardedStopOrder)?.name ?? null;
  return {
    result,
    scannedAt,
    ticket: {
      ...p,
      cancelledAt: null,
      trip: { id: data.tripId, lineCode: data.lineCode, departureAt: data.departureAt },
      boardedStop,
    },
  };
}
