import { z } from 'zod';
import { queryBoolean, requiredText, uuidSchema } from './common';
import { type RouteDirection } from './routes';
import { dateSchema, timeSchema } from './time';
import { type VehicleStatus } from './vehicles';

export const TRIP_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED'] as const;
export const tripStatusSchema = z.enum(TRIP_STATUSES, { error: 'Elegí el estado.' });
export type TripStatus = z.infer<typeof tripStatusSchema>;

/** Fixed text of each state (docs/DESIGN.md §7). */
export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En ruta',
  FINISHED: 'Finalizado',
  CANCELLED: 'Cancelado',
};

/** The week view asks for every trip of 7 days in one page. */
export const MAX_TRIPS_PAGE_LIMIT = 1000;

export const listTripsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_TRIPS_PAGE_LIMIT).default(20),
  /** Service days, both inclusive. */
  from: dateSchema('la fecha desde').optional(),
  to: dateSchema('la fecha hasta').optional(),
  lineId: uuidSchema.optional(),
  routeId: uuidSchema.optional(),
  scheduleId: uuidSchema.optional(),
  driverId: uuidSchema.optional(),
  status: tripStatusSchema.optional(),
  /** Trips without vehicle or driver. */
  unassigned: queryBoolean,
});
export type ListTripsQuery = z.infer<typeof listTripsQuerySchema>;

const optionalId = z.preprocess((v) => (v === '' ? null : v), uuidSchema.nullable().default(null));

/** Extra trip outside the schedules (SPEC §7, POST /trips). */
export const createTripSchema = z.object({
  routeId: z.uuid({ error: 'Elegí el recorrido.' }),
  date: dateSchema('la fecha'),
  time: timeSchema('la hora de salida'),
  vehicleId: optionalId,
  driverId: optionalId,
});
export type CreateTripInput = z.infer<typeof createTripSchema>;
export type CreateTripForm = z.input<typeof createTripSchema>;

/** Null clears the assignment. */
export const assignTripSchema = z.object({
  vehicleId: optionalId,
  driverId: optionalId,
});
export type AssignTripInput = z.infer<typeof assignTripSchema>;

export const cancelTripSchema = z.object({
  /** Shown to the passengers. */
  reason: requiredText(500, 'El motivo'),
});
export type CancelTripInput = z.infer<typeof cancelTripSchema>;

/** GET /trips/:id/sales: what cancelling the trip gives back (every sold ticket, 100 %). */
export interface TripSales {
  purchases: number;
  tickets: number;
  /** Decimal string. */
  total: string;
}

/** Half open ranges [aStart, aEnd) and [bStart, bEnd) share time (same as tstzrange &&). */
export function rangesOverlap(
  aStart: Date | number,
  aEnd: Date | number,
  bStart: Date | number,
  bEnd: Date | number,
): boolean {
  return +aStart < +bEnd && +bStart < +aEnd;
}

export interface TripVehicle {
  id: string;
  plate: string;
  internalNumber: string | null;
  capacity: number;
}

export interface TripDriver {
  id: string;
  fullName: string;
}

export interface TripSummary {
  id: string;
  routeId: string;
  routeName: string;
  direction: RouteDirection;
  lineId: string;
  lineCode: string;
  lineName: string;
  origin: string | null;
  destination: string | null;
  scheduleId: string | null;
  serviceDate: string;
  departureAt: string;
  arrivalAt: string;
  status: TripStatus;
  vehicle: TripVehicle | null;
  driver: TripDriver | null;
  cancelReason: string | null;
}

export interface TripStopTime {
  routeStopId: string;
  stopId: string;
  stopName: string;
  city: string;
  isTerminal: boolean;
  stopOrder: number;
  /** Estimated from the route's minutes and dwell times. */
  arrivalAt: string;
  departureAt: string;
  boardingAllowed: boolean;
  alightingAllowed: boolean;
}

export interface TripDetail extends TripSummary {
  stops: TripStopTime[];
  actualDepartureAt: string | null;
  actualArrivalAt: string | null;
  createdAt: string;
}

/** Why a vehicle or driver cannot take a trip (docs/DESIGN.md §6.2, Asignar). */
export const ASSIGNMENT_ISSUES = [
  'vehicle_inactive',
  'vehicle_maintenance',
  'driver_inactive',
  'license_missing',
  'license_expired',
  'overlap',
] as const;
export type AssignmentIssueCode = (typeof ASSIGNMENT_ISSUES)[number];

export interface AssignmentIssue {
  code: AssignmentIssueCode;
  message: string;
  /** The trip that takes the same time, for `overlap`. */
  conflictTripId?: string;
}

export interface VehicleOption {
  id: string;
  plate: string;
  internalNumber: string | null;
  brand: string;
  model: string;
  capacity: number;
  status: VehicleStatus;
  issue: AssignmentIssue | null;
}

export interface DriverOption {
  id: string;
  fullName: string;
  licenseExpiresAt: string | null;
  issue: AssignmentIssue | null;
}

export interface AssignmentOptions {
  vehicles: VehicleOption[];
  drivers: DriverOption[];
}
