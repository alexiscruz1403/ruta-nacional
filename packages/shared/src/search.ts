import { z } from 'zod';
import { type DeckSize, type SeatType } from './seat-layouts';
import { dateSchema } from './time';

/** Most seats one purchase can hold (one per passenger). */
export const MAX_PASSENGERS = 5;

export const passengersCountSchema = z.coerce
  .number({ error: 'Elegí cuántos pasajeros viajan.' })
  .int()
  .min(1, 'Viaja al menos un pasajero.')
  .max(MAX_PASSENGERS, `Podés comprar hasta ${MAX_PASSENGERS} pasajes por vez.`);

/** GET /search/trips (SPEC §7). */
export const searchTripsQuerySchema = z
  .object({
    origin: z.uuid({ error: 'Elegí dónde subís.' }),
    destination: z.uuid({ error: 'Elegí dónde bajás.' }),
    date: dateSchema('la fecha'),
    passengers: passengersCountSchema.default(1),
  })
  .refine((q) => q.origin !== q.destination, {
    path: ['destination'],
    message: 'Elegí una parada de bajada distinta de la de subida.',
  });
export type SearchTripsQuery = z.infer<typeof searchTripsQuerySchema>;

/** Kind of service, from the seats of the vehicle's layout. */
export const SERVICE_KINDS = ['SEMI_CAMA', 'CAMA', 'MIXED'] as const;
export type ServiceKind = (typeof SERVICE_KINDS)[number];
export const SERVICE_LABELS: Record<ServiceKind, string> = {
  SEMI_CAMA: 'Semicama',
  CAMA: 'Cama',
  MIXED: 'Cama y semicama',
};

/** Cama when at least two thirds of the seats are cama, semicama when two thirds are not. */
export function serviceOf(seatTypes: readonly SeatType[]): ServiceKind {
  const cama = seatTypes.filter((t) => t === 'CAMA').length;
  if (cama * 3 >= seatTypes.length * 2) return 'CAMA';
  if (cama * 3 <= seatTypes.length) return 'SEMI_CAMA';
  return 'MIXED';
}

export interface StopRef {
  stopId: string;
  name: string;
  city: string;
}

/** A stop of the route of a trip, with its estimated times and cumulative fare. */
export interface SegmentStop extends StopRef {
  stopOrder: number;
  isTerminal: boolean;
  arrivalAt: string;
  departureAt: string;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
  /** Cumulative fare from the first stop (decimal string). */
  fareFromStart: string;
}

export interface TripOption {
  tripId: string;
  lineCode: string;
  lineName: string;
  routeName: string;
  service: ServiceKind;
  /** Departure from the boarding stop. */
  departureAt: string;
  /** Arrival at the alighting stop. */
  arrivalAt: string;
  durationMinutes: number;
  fromOrder: number;
  toOrder: number;
  /** Price of the segment (decimal string). */
  price: string;
  freeSeats: number;
  capacity: number;
  /** Every stop of the route, for the mini strip. */
  stops: { name: string; city: string; stopOrder: number }[];
}

export interface SearchDay {
  date: string;
  /** Lowest price among the trips with room that day. */
  fromPrice: string | null;
}

export interface SearchResult {
  origin: StopRef;
  destination: StopRef;
  date: string;
  passengers: number;
  trips: TripOption[];
  days: SearchDay[];
}

/** GET /trips/:id/seats?from&to (stop orders). */
export const seatsQuerySchema = z
  .object({
    from: z.coerce.number({ error: 'Elegí la parada de subida.' }).int().min(1),
    to: z.coerce.number({ error: 'Elegí la parada de bajada.' }).int().min(2),
  })
  .refine((q) => q.from < q.to, {
    path: ['to'],
    message: 'La bajada tiene que ser después de la subida.',
  });
export type SeatsQuery = z.infer<typeof seatsQuerySchema>;

export const SEAT_STATES = ['FREE', 'HELD', 'SOLD'] as const;
export type SeatState = (typeof SEAT_STATES)[number];

export interface TripSeat {
  number: number;
  deck: number;
  row: number;
  col: number;
  type: SeatType;
  state: SeatState;
}

export interface TripSeats {
  tripId: string;
  lineCode: string;
  lineName: string;
  routeName: string;
  service: ServiceKind;
  internalNumber: string | null;
  serviceDate: string;
  departureAt: string;
  from: number;
  to: number;
  price: string;
  stops: SegmentStop[];
  decks: DeckSize[];
  seats: TripSeat[];
}

// ─── Rules shared by the API and the web ──────────────────────────────────────

const toCents = (amount: string | number) => Math.round(Number(amount) * 100);

/** Price of a segment: fare(to) − fare(from), computed in cents (SPEC RNF17). */
export function segmentPrice(fareFrom: string | number, fareTo: string | number): string {
  return ((toCents(fareTo) - toCents(fareFrom)) / 100).toFixed(2);
}

/** `price × count`, in cents. */
export function multiplyPrice(price: string | number, count: number): string {
  return ((toCents(price) * count) / 100).toFixed(2);
}

export type SeatsLeftKind = 'many' | 'few' | 'short' | 'none';

/** How the departures board reads the free seats (docs/DESIGN.md §5.5). */
export function seatsLeft(free: number, passengers: number): { kind: SeatsLeftKind; text: string } {
  if (free <= 0) return { kind: 'none', text: 'Agotado' };
  if (free < passengers) return { kind: 'short', text: `Solo ${free}` };
  if (free <= 5) return { kind: 'few', text: free === 1 ? 'último' : 'últimos' };
  return { kind: 'many', text: 'libres' };
}

export interface PickStop {
  stopOrder: number;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export interface PickState {
  from: number;
  to: number;
  /** The next touch sets the boarding stop (`from`) or the alighting stop (`to`). */
  next: 'from' | 'to';
}

/**
 * Segment pick on the route strip (docs/DESIGN.md §5.1): the first touch sets the boarding
 * stop, the second the alighting stop when it is further on; touching an earlier or the
 * same stop sets the boarding stop again. Returns null when the touch changes nothing.
 */
export function nextPick(
  state: PickState,
  order: number,
  stops: readonly PickStop[],
): PickState | null {
  const stop = stops.find((s) => s.stopOrder === order);
  if (!stop) return null;
  if (state.next === 'to' && order > state.from) {
    if (!stop.alightingAllowed) return null;
    return { from: state.from, to: order, next: 'from' };
  }
  if (!stop.boardingAllowed) return null;
  const firstAlighting = stops.find((s) => s.stopOrder > order && s.alightingAllowed);
  if (!firstAlighting) return null;
  const keepTo =
    state.to > order && stops.some((s) => s.stopOrder === state.to && s.alightingAllowed);
  return { from: order, to: keepTo ? state.to : firstAlighting.stopOrder, next: 'to' };
}
