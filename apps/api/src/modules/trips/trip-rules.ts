import {
  type AssignmentIssue,
  TIME_ZONE,
  type TripDetail,
  type TripSummary,
  rangesOverlap,
} from '@boleteria/shared';
import { type Prisma, type UserRole, type VehicleStatus } from '../../generated/prisma/client';

const MINUTE = 60_000;

/** 409 when the EXCLUDE constraint of the trips table wins a race. */
export const ASSIGNMENT_TAKEN =
  'El vehículo o el conductor ya tiene otro viaje en ese horario. Actualizá y probá de nuevo.';

/** `date` columns travel as midnight UTC. */
export const toDbDate = (day: string) => new Date(`${day}T00:00:00Z`);
export const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);
/** `time` columns travel as 1970-01-01 in UTC. */
export const toDbTime = (time: string) => new Date(`1970-01-01T${time}:00Z`);
export const fromDbTime = (d: Date) => d.toISOString().slice(11, 16);

export const addMinutes = (at: Date, minutes: number) => new Date(at.getTime() + minutes * MINUTE);

const shortDateTime = new Intl.DateTimeFormat('es-AR', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "L1 del 24/12 a las 06:00", how a trip is named in messages. */
export function describeTrip(t: { lineCode: string; departureAt: Date }): string {
  const parts = shortDateTime.formatToParts(t.departureAt);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${t.lineCode} del ${get('day')}/${get('month')} a las ${get('hour')}:${get('minute')}`;
}

export function vehicleIssue(v: { status: VehicleStatus }): AssignmentIssue | null {
  if (v.status === 'MAINTENANCE') {
    return { code: 'vehicle_maintenance', message: 'El vehículo está en taller.' };
  }
  if (v.status === 'INACTIVE') {
    return { code: 'vehicle_inactive', message: 'El vehículo está fuera de servicio.' };
  }
  return null;
}

export interface DriverCandidate {
  active: boolean;
  role: UserRole;
  driverProfile: { licenseExpiresAt: Date } | null;
}

/** The license has to be valid on the service day (valid through its expiry day). */
export function driverIssue(d: DriverCandidate, serviceDate: string): AssignmentIssue | null {
  if (!d.active || d.role !== 'DRIVER') {
    return { code: 'driver_inactive', message: 'El conductor no está activo.' };
  }
  if (!d.driverProfile) {
    return { code: 'license_missing', message: 'El conductor no tiene la licencia cargada.' };
  }
  if (fromDbDate(d.driverProfile.licenseExpiresAt) < serviceDate) {
    return { code: 'license_expired', message: 'La licencia del conductor está vencida.' };
  }
  return null;
}

export interface BusyTrip {
  id: string;
  departureAt: Date;
  arrivalAt: Date;
  lineCode: string;
}

/** The first trip that shares time with [departureAt, arrivalAt), as an issue. */
export function overlapIssue(
  busy: readonly BusyTrip[],
  departureAt: Date,
  arrivalAt: Date,
): AssignmentIssue | null {
  const conflict = busy.find((b) =>
    rangesOverlap(b.departureAt, b.arrivalAt, departureAt, arrivalAt),
  );
  if (!conflict) return null;
  return {
    code: 'overlap',
    message: `Ya tiene el viaje ${describeTrip(conflict)} en ese horario.`,
    conflictTripId: conflict.id,
  };
}

// ─── Mapping ──────────────────────────────────────────────────────────────────

export const tripInclude = {
  route: {
    include: {
      line: true,
      stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
    },
  },
  vehicle: true,
  driver: true,
} as const satisfies Prisma.TripInclude;
export type TripRow = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

export function toTripSummary(t: TripRow): TripSummary {
  const stops = t.route.stops;
  const first = stops[0];
  const last = stops.at(-1);
  return {
    id: t.id,
    routeId: t.routeId,
    routeName: t.route.name,
    direction: t.route.direction,
    lineId: t.route.lineId,
    lineCode: t.route.line.code,
    lineName: t.route.line.name,
    origin: first?.stop.city ?? null,
    destination: last && last !== first ? last.stop.city : null,
    scheduleId: t.scheduleId,
    serviceDate: fromDbDate(t.serviceDate),
    departureAt: t.departureAt.toISOString(),
    arrivalAt: t.arrivalAt.toISOString(),
    status: t.status,
    vehicle: t.vehicle
      ? {
          id: t.vehicle.id,
          plate: t.vehicle.plate,
          internalNumber: t.vehicle.internalNumber,
          capacity: t.vehicle.capacity,
        }
      : null,
    driver: t.driver ? { id: t.driver.id, fullName: t.driver.fullName } : null,
    cancelReason: t.cancelReason,
  };
}

export function toTripDetail(t: TripRow): TripDetail {
  return {
    ...toTripSummary(t),
    stops: t.route.stops.map((rs) => {
      const arrivalAt = addMinutes(t.departureAt, rs.minutesFromStart);
      return {
        routeStopId: rs.id,
        stopId: rs.stopId,
        stopName: rs.stop.name,
        city: rs.stop.city,
        isTerminal: rs.stop.terminalId !== null,
        stopOrder: rs.stopOrder,
        arrivalAt: arrivalAt.toISOString(),
        departureAt: addMinutes(arrivalAt, rs.dwellMinutes).toISOString(),
        boardingAllowed: rs.boardingAllowed,
        alightingAllowed: rs.alightingAllowed,
      };
    }),
    actualDepartureAt: t.actualDepartureAt?.toISOString() ?? null,
    actualArrivalAt: t.actualArrivalAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
  };
}
