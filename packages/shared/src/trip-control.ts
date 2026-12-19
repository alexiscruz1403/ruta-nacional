import { z } from 'zod';
import { type BoardingStatus } from './boarding';
import { occurredAtSchema, requiredText, uuidSchema } from './common';
import { type Paginated } from './api';
import { paginationQuerySchema } from './pagination';
import { type TripStatus } from './trips';

// ─── Incidents ────────────────────────────────────────────────────────────────

export const INCIDENT_TYPES = [
  'DELAY',
  'MECHANICAL',
  'ACCIDENT',
  'ROAD',
  'PASSENGER',
  'OTHER',
] as const;
export type IncidentType = (typeof INCIDENT_TYPES)[number];
export const incidentTypeSchema = z.enum(INCIDENT_TYPES, { error: 'Elegí el tipo.' });

/** docs/DESIGN.md §7. */
export const INCIDENT_TYPE_LABELS: Record<IncidentType, string> = {
  DELAY: 'Demora',
  MECHANICAL: 'Mecánica',
  ACCIDENT: 'Accidente',
  ROAD: 'Estado de la ruta',
  PASSENGER: 'Pasajero',
  OTHER: 'Otra',
};

export const MAX_INCIDENT_DELAY_MINUTES = 1440;
export const MAX_INCIDENT_PHOTOS = 4;

/** POST /trips/:id/incidents. The delay can be left empty. */
export const createIncidentSchema = z.object({
  type: incidentTypeSchema,
  description: requiredText(2000, 'La descripción'),
  delayMinutes: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ error: 'Ingresá los minutos de demora.' })
      .int('Ingresá minutos enteros.')
      .min(0, 'La demora no puede ser negativa.')
      .max(MAX_INCIDENT_DELAY_MINUTES, `Como máximo ${MAX_INCIDENT_DELAY_MINUTES} minutos.`)
      .optional(),
  ),
  routeStopId: z.preprocess((v) => (v === '' || v === null ? undefined : v), uuidSchema.optional()),
  fileIds: z
    .array(uuidSchema)
    .max(MAX_INCIDENT_PHOTOS, `Podés adjuntar hasta ${MAX_INCIDENT_PHOTOS} fotos.`)
    .default([]),
  occurredAt: occurredAtSchema,
});

/** Body of start, arrive, depart and finish: empty, or the time of a replayed action. */
// A POST without a body (the usual case) arrives as undefined.
export const tripControlSchema = z.preprocess(
  (v) => v ?? {},
  z.object({ occurredAt: occurredAtSchema }),
);
export type TripControlInput = z.infer<typeof tripControlSchema>;

/** Late by more than this, a replayed action is in the future: the device clock is wrong. */
export const OCCURRED_AT_TOLERANCE_MS = 60_000;

/**
 * Why a replayed time cannot be taken, or null. It cannot be ahead of the server (beyond a
 * small tolerance) nor before the trip's boarding window opened.
 */
export function occurredAtError(at: Date, opensAt: Date, now: Date = new Date()): string | null {
  if (+at > +now + OCCURRED_AT_TOLERANCE_MS)
    return 'La hora del evento no puede estar en el futuro.';
  if (+at < +opensAt) return 'La hora del evento es anterior al embarque del viaje.';
  return null;
}
export type CreateIncidentInput = z.infer<typeof createIncidentSchema>;
export type CreateIncidentForm = z.input<typeof createIncidentSchema>;

export const INCIDENT_FILTERS = ['open', 'resolved'] as const;
export type IncidentFilter = (typeof INCIDENT_FILTERS)[number];

/** GET /incidents. */
export const listIncidentsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(INCIDENT_FILTERS).optional(),
});
export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;

export interface IncidentPhoto {
  fileId: string;
  /** Presigned for 5 minutes; null when storage is not configured. */
  url: string | null;
}

export interface Incident {
  id: string;
  type: IncidentType;
  description: string;
  delayMinutes: number | null;
  stop: { routeStopId: string; name: string } | null;
  reportedBy: { id: string; fullName: string };
  createdAt: string;
  resolvedAt: string | null;
  resolvedBy: { id: string; fullName: string } | null;
  photos: IncidentPhoto[];
  trip: {
    id: string;
    lineCode: string;
    departureAt: string;
    origin: string | null;
    destination: string | null;
  };
}

/** GET /incidents: page plus the open ones in total, for the badge of the rail. */
export interface IncidentList extends Paginated<Incident> {
  openCount: number;
}

// ─── Stops: actual times and delays ───────────────────────────────────────────

/** What the driver does next (docs/DESIGN.md §6.3, Control del viaje). */
export type StopAction =
  | { kind: 'start' }
  | { kind: 'depart'; stopOrder: number }
  | { kind: 'arrive'; stopOrder: number }
  | { kind: 'finish' }
  | { kind: 'none' };

export interface StopProgress {
  stopOrder: number;
  actualArrival: string | Date | null;
  actualDeparture: string | Date | null;
  skipped: boolean;
}

/** Last stop the bus reached (arrived at or left), or null if none. */
export function lastReachedStop<T extends StopProgress>(stops: readonly T[]): T | null {
  let last: T | null = null;
  for (const s of stops) if (s.actualArrival || s.actualDeparture) last = s;
  return last;
}

/**
 * The single action of the trip control screen: start, then "Salir de X" and "Llegué a Y" in
 * turns, and finish at the last stop. `stops` are ordered by stopOrder.
 */
export function nextStopAction(status: TripStatus, stops: readonly StopProgress[]): StopAction {
  if (status === 'SCHEDULED') return { kind: 'start' };
  if (status !== 'IN_PROGRESS') return { kind: 'none' };
  const last = stops.at(-1);
  const current = lastReachedStop(stops);
  if (!current || !last) return { kind: 'finish' };
  if (current.stopOrder === last.stopOrder) return { kind: 'finish' };
  if (!current.actualDeparture) return { kind: 'depart', stopOrder: current.stopOrder };
  const next = stops.find((s) => s.stopOrder > current.stopOrder && !s.skipped);
  return next ? { kind: 'arrive', stopOrder: next.stopOrder } : { kind: 'finish' };
}

/** Whole minutes between the scheduled and the actual time; negative when early. */
export function delayMinutes(scheduled: string | Date, actual: string | Date): number {
  return Math.round((+new Date(actual) - +new Date(scheduled)) / 60_000);
}

// ─── Timeline ─────────────────────────────────────────────────────────────────

export interface TimelineStop {
  routeStopId: string;
  stopOrder: number;
  name: string;
  city: string;
  scheduledArrival: string;
  scheduledDeparture: string;
  actualArrival: string | null;
  actualDeparture: string | null;
  skipped: boolean;
  /** Actual minus scheduled arrival; null while the bus has not got there. */
  delayMinutes: number | null;
  /** Expected arrival: the actual one once reached, else scheduled plus the current delay. */
  estimatedArrival: string;
}

/** GET /trips/:id/timeline. */
export interface TripTimeline {
  tripId: string;
  status: TripStatus;
  actualDepartureAt: string | null;
  actualArrivalAt: string | null;
  /** Stop the bus is at or last left; null before starting. */
  currentStopOrder: number | null;
  /** True while the bus is stopped at `currentStopOrder`. */
  atStop: boolean;
  /** Delay of the last stop event (0 when early or not started). */
  delayMinutes: number;
  next: StopAction;
  stops: TimelineStop[];
}

/** POST /trips/:id/stops/:routeStopId/depart and POST /trips/:id/finish. */
export interface TripControlResult {
  timeline: TripTimeline;
  /** Pending passengers that became NO_SHOW. */
  noShow: number;
}

interface TimelineInputStop {
  routeStopId: string;
  stopOrder: number;
  name: string;
  city: string;
  scheduledArrival: Date;
  scheduledDeparture: Date;
  actualArrival: Date | null;
  actualDeparture: Date | null;
  skipped: boolean;
}

/** Builds the timeline from the scheduled times and the recorded stop events. */
export function buildTimeline(
  trip: {
    id: string;
    status: TripStatus;
    actualDepartureAt: Date | null;
    actualArrivalAt: Date | null;
  },
  stops: readonly TimelineInputStop[],
  now: Date | number = Date.now(),
): TripTimeline {
  const current = lastReachedStop(stops);
  let delay = 0;
  if (current) {
    delay = current.actualDeparture
      ? delayMinutes(current.scheduledDeparture, current.actualDeparture)
      : delayMinutes(current.scheduledArrival, current.actualArrival!);
  }
  // Being early does not move the next stops earlier: the bus waits.
  const ahead = Math.max(delay, 0);
  const live = trip.status === 'IN_PROGRESS';
  return {
    tripId: trip.id,
    status: trip.status,
    actualDepartureAt: trip.actualDepartureAt?.toISOString() ?? null,
    actualArrivalAt: trip.actualArrivalAt?.toISOString() ?? null,
    currentStopOrder: current?.stopOrder ?? null,
    atStop: !!current && !current.actualDeparture,
    delayMinutes: ahead,
    next: nextStopAction(trip.status, stops),
    stops: stops.map((s) => {
      const reached = s.actualArrival ?? s.actualDeparture;
      let estimated = reached ?? new Date(+s.scheduledArrival + ahead * 60_000);
      if (!reached && live && +estimated < +now) estimated = new Date(now);
      return {
        routeStopId: s.routeStopId,
        stopOrder: s.stopOrder,
        name: s.name,
        city: s.city,
        scheduledArrival: s.scheduledArrival.toISOString(),
        scheduledDeparture: s.scheduledDeparture.toISOString(),
        actualArrival: s.actualArrival?.toISOString() ?? null,
        actualDeparture: s.actualDeparture?.toISOString() ?? null,
        skipped: s.skipped,
        delayMinutes: s.actualArrival ? delayMinutes(s.scheduledArrival, s.actualArrival) : null,
        estimatedArrival: estimated.toISOString(),
      };
    }),
  };
}

// ─── Realtime (Socket.IO, namespace /rt) ──────────────────────────────────────

export const REALTIME_NAMESPACE = '/rt';
export const REALTIME_PATH = '/socket.io';

export const RT = {
  join: 'trip:join',
  leave: 'trip:leave',
  seatHeld: 'seat.held',
  seatSold: 'seat.sold',
  seatReleased: 'seat.released',
  tripStatus: 'trip.status',
  passengerBoarded: 'passenger.boarded',
  incidentCreated: 'incident.created',
} as const;

export const tripRoomSchema = z.object({ tripId: uuidSchema });

/** seat.held / seat.sold / seat.released, to the room `trip:{id}`. */
export interface SeatRealtimeEvent {
  tripId: string;
  seats: number[];
  segment: [number, number];
}

/** trip.status, to the staff room `trip-tracking:{id}`. */
export interface TripStatusEvent {
  tripId: string;
  status: TripStatus;
  currentStop: number | null;
  delayMinutes: number;
}

/** passenger.boarded, to the staff room (any change of boarding status). */
export interface PassengerBoardedEvent {
  tripId: string;
  ticketCode: string;
  seat: number;
  boardingStatus: BoardingStatus;
}

/** incident.created / resolved, to the staff room. */
export interface IncidentEvent {
  tripId: string;
  incidentId: string;
}
