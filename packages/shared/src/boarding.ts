import { z } from 'zod';
import { occurredAtSchema } from './common';
import { type TripStatus, type TripSummary } from './trips';

// ─── States (docs/DESIGN.md §7, §5.7) ─────────────────────────────────────────

export const BOARDING_STATUSES = ['PENDING', 'BOARDED', 'ALIGHTED', 'NO_SHOW'] as const;
export type BoardingStatus = (typeof BOARDING_STATUSES)[number];
export const boardingStatusSchema = z.enum(BOARDING_STATUSES, { error: 'Estado inválido.' });
export const BOARDING_STATUS_LABELS: Record<BoardingStatus, string> = {
  PENDING: 'Pendiente',
  BOARDED: 'A bordo',
  ALIGHTED: 'Bajó',
  NO_SHOW: 'No se presentó',
};

export const SCAN_RESULTS = [
  'OK',
  'ALREADY_BOARDED',
  'WRONG_TRIP',
  'WRONG_STOP',
  'CANCELLED',
  'INVALID',
] as const;
export type ScanResult = (typeof SCAN_RESULTS)[number];

/** Title of the scanner verdict. */
export const SCAN_RESULT_LABELS: Record<ScanResult, string> = {
  OK: 'Puede subir',
  ALREADY_BOARDED: 'Ya embarcó',
  WRONG_TRIP: 'Otro viaje',
  WRONG_STOP: 'Otra parada',
  CANCELLED: 'Boleto cancelado',
  INVALID: 'QR no válido',
};

// ─── Boarding window ──────────────────────────────────────────────────────────

/**
 * A trip not started yet can board passengers from this long before the departure until this
 * long after the scheduled arrival. Once started, boarding stays open until it finishes.
 */
export const BOARDING_WINDOW_MINUTES = 120;

interface WindowTrip {
  status: TripStatus;
  departureAt: string | Date;
  arrivalAt: string | Date;
}

export function boardingWindow(trip: WindowTrip): { opensAt: Date; closesAt: Date } {
  const margin = BOARDING_WINDOW_MINUTES * 60_000;
  return {
    opensAt: new Date(new Date(trip.departureAt).getTime() - margin),
    closesAt: new Date(new Date(trip.arrivalAt).getTime() + margin),
  };
}

/** Why passengers of the trip cannot be boarded now, or null when they can. */
export function boardingClosedReason(
  trip: WindowTrip,
  now: Date | number = Date.now(),
): string | null {
  if (trip.status === 'CANCELLED') return 'El viaje está cancelado.';
  if (trip.status === 'FINISHED') return 'El viaje ya terminó.';
  if (trip.status === 'IN_PROGRESS') return null;
  const { opensAt, closesAt } = boardingWindow(trip);
  if (+now < +opensAt) return 'El embarque abre 2 horas antes de la salida.';
  if (+now > +closesAt) return 'El embarque de este viaje ya cerró.';
  return null;
}

// ─── Rules ────────────────────────────────────────────────────────────────────

/** Manual changes the driver can make (undo included). */
const TRANSITIONS: Record<BoardingStatus, readonly BoardingStatus[]> = {
  PENDING: ['BOARDED', 'NO_SHOW'],
  BOARDED: ['PENDING', 'ALIGHTED'],
  ALIGHTED: ['BOARDED'],
  NO_SHOW: ['BOARDED', 'PENDING'],
};

export function canChangeBoarding(from: BoardingStatus, to: BoardingStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export interface ScannedTicket {
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  tripId: string;
  boardingStatus: BoardingStatus;
  fromOrder: number;
}

/** Verdict of a QR read on a trip, standing at a stop (docs/DESIGN.md §5.7). */
export function scanVerdict(
  ticket: ScannedTicket | null,
  tripId: string,
  stopOrder: number,
): ScanResult {
  // An unpaid hold has a QR only by mistake: it is not a ticket yet.
  if (!ticket || ticket.status === 'HELD') return 'INVALID';
  if (ticket.status !== 'CONFIRMED') return 'CANCELLED';
  if (ticket.tripId !== tripId) return 'WRONG_TRIP';
  if (ticket.boardingStatus === 'BOARDED' || ticket.boardingStatus === 'ALIGHTED') {
    return 'ALREADY_BOARDED';
  }
  if (ticket.fromOrder !== stopOrder) return 'WRONG_STOP';
  return 'OK';
}

/**
 * The QR holds the URL of the public verification page; a scanner may also hand over the bare
 * payload. Returns the payload (last path segment) or null.
 */
export function qrPayloadFrom(text: string): string | null {
  const clean = text.trim().split(/[?#]/)[0]!.replace(/\/+$/, '');
  const last = clean.split('/').pop() ?? '';
  let payload: string;
  try {
    payload = decodeURIComponent(last);
  } catch {
    return null;
  }
  return /^[A-Za-z0-9_.-]+$/.test(payload) ? payload : null;
}

/**
 * Ticket code typed by hand as a fallback for a long QR link: `TK-4Q8Z2M`, also lowercase,
 * without the dash or the `TK` prefix. Returns the normalized code or null.
 */
export function ticketCodeFrom(text: string): string | null {
  const match = /^(?:TK)?-?([A-Z0-9]{6})$/.exec(text.toUpperCase().replace(/\s+/g, ''));
  return match ? `TK-${match[1]}` : null;
}

// ─── Input ────────────────────────────────────────────────────────────────────

const stopOrderSchema = z.coerce
  .number({ error: 'Elegí la parada.' })
  .int('Elegí la parada.')
  .min(1, 'Elegí la parada.')
  .max(200, 'Elegí la parada.');

/** POST /trips/:id/scan. */
export const scanTicketSchema = z.object({
  qr: z
    .string({ error: 'Escaneá o escribí el código del boleto.' })
    .trim()
    .min(1, 'Escaneá o escribí el código del boleto.')
    .max(500, 'El código es demasiado largo.'),
  /** Stop where the driver is standing. */
  stopOrder: stopOrderSchema,
});
export type ScanTicketInput = z.infer<typeof scanTicketSchema>;

/** PATCH /tickets/:code/boarding. */
export const setBoardingSchema = z.object({
  status: boardingStatusSchema,
  /** Where the passenger got on; defaults to the ticket's own stop. */
  stopOrder: stopOrderSchema.optional(),
  occurredAt: occurredAtSchema,
});
export type SetBoardingInput = z.infer<typeof setBoardingSchema>;

/** GET /trips/:id/passengers. */
export const passengersQuerySchema = z.object({
  /** Only the passengers who get on or off at this stop. */
  stopOrder: stopOrderSchema.optional(),
});
export type PassengersQuery = z.infer<typeof passengersQuerySchema>;

// ─── Output ───────────────────────────────────────────────────────────────────

export interface TripPassenger {
  /** Id the QR carries: lets the driver's app check a QR without signal. */
  ticketId: string;
  code: string;
  /** Purchase the ticket belongs to (link to its detail in the back office). */
  purchaseCode: string;
  seatNumber: number;
  firstName: string | null;
  lastName: string | null;
  docType: string | null;
  docNumber: string | null;
  fromOrder: number;
  toOrder: number;
  origin: string;
  destination: string;
  boardingStatus: BoardingStatus;
  boardedAt: string | null;
  boardedStopOrder: number | null;
  alightedAt: string | null;
}

export interface PassengerStop {
  stopOrder: number;
  name: string;
  city: string;
  /** Estimated. */
  arrivalAt: string;
  departureAt: string;
  /** Confirmed tickets that get on / off here. */
  boarding: number;
  alighting: number;
}

export interface BoardingCounts {
  sold: number;
  pending: number;
  boarded: number;
  alighted: number;
  noShow: number;
}

/** GET /trips/:id/passengers. */
export interface TripPassengers {
  tripId: string;
  lineCode: string;
  status: TripStatus;
  departureAt: string;
  arrivalAt: string;
  capacity: number | null;
  /** Stop the bus is at or last left, from the trip control; null before starting. */
  currentStopOrder: number | null;
  /** Null while boarding is open. */
  closedReason: string | null;
  stops: PassengerStop[];
  passengers: TripPassenger[];
  counts: BoardingCounts;
}

/** POST /trips/:id/scan. */
export interface ScanResponse {
  result: ScanResult;
  scannedAt: string;
  /** Null when the QR matches no ticket. */
  ticket:
    | (TripPassenger & {
        cancelledAt: string | null;
        /** The ticket's own trip, shown for WRONG_TRIP. */
        trip: { id: string; lineCode: string; departureAt: string };
        /** Name of the stop where it boarded, for ALREADY_BOARDED. */
        boardedStop: string | null;
      })
    | null;
}

/** Row of a driver's trip list (GET /drivers/me/trips). */
export interface DriverTrip extends TripSummary {
  /** Confirmed tickets. */
  sold: number;
  /** Confirmed tickets that get on at the first stop. */
  boardingFirst: number;
  boarded: number;
}
