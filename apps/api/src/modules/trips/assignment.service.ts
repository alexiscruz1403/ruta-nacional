import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type AssignmentIssue,
  type AssignmentOptions,
  type DriverOption,
  type VehicleOption,
} from '@boleteria/shared';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type BusyTrip, driverIssue, fromDbDate, overlapIssue, vehicleIssue } from './trip-rules';

type Db = PrismaService | Prisma.TransactionClient;

export interface TripWindow {
  departureAt: Date;
  arrivalAt: Date;
  serviceDate: string;
  /** The trip being edited, left out of the overlap check. */
  excludeTripId?: string;
}

export interface Busy {
  byVehicle: Map<string, BusyTrip[]>;
  byDriver: Map<string, BusyTrip[]>;
}

const push = (map: Map<string, BusyTrip[]>, key: string, trip: BusyTrip) => {
  const list = map.get(key);
  if (list) list.push(trip);
  else map.set(key, [trip]);
};

/**
 * Rules of the assignment panel (docs/DESIGN.md §6.2): the vehicle has to be active, the driver
 * has to be active with a valid license on the service day, and neither may be on another trip
 * at the same time. The EXCLUDE constraints of the trips table back the last rule up.
 */
@Injectable()
export class AssignmentService {
  constructor(private readonly prisma: PrismaService) {}

  /** Non cancelled trips with a vehicle or driver that share time with [from, to). */
  async busy(
    from: Date,
    to: Date,
    filter: { vehicleIds?: string[]; driverIds?: string[]; excludeTripId?: string } = {},
    db: Db = this.prisma,
  ): Promise<Busy> {
    const or: Prisma.TripWhereInput[] = [];
    if (filter.vehicleIds) or.push({ vehicleId: { in: filter.vehicleIds } });
    else or.push({ vehicleId: { not: null } });
    if (filter.driverIds) or.push({ driverId: { in: filter.driverIds } });
    else or.push({ driverId: { not: null } });
    const rows = await db.trip.findMany({
      where: {
        status: { not: 'CANCELLED' },
        departureAt: { lt: to },
        arrivalAt: { gt: from },
        OR: or,
        ...(filter.excludeTripId ? { id: { not: filter.excludeTripId } } : {}),
      },
      select: {
        id: true,
        vehicleId: true,
        driverId: true,
        departureAt: true,
        arrivalAt: true,
        route: { select: { line: { select: { code: true } } } },
      },
      orderBy: { departureAt: 'asc' },
    });
    const busy: Busy = { byVehicle: new Map(), byDriver: new Map() };
    for (const r of rows) {
      const trip = {
        id: r.id,
        departureAt: r.departureAt,
        arrivalAt: r.arrivalAt,
        lineCode: r.route.line.code,
      };
      if (r.vehicleId) push(busy.byVehicle, r.vehicleId, trip);
      if (r.driverId) push(busy.byDriver, r.driverId, trip);
    }
    return busy;
  }

  /** Every vehicle and driver, with the reason it cannot take the trip (null = it can). */
  async options(window: TripWindow): Promise<AssignmentOptions> {
    const [vehicles, drivers, busy] = await Promise.all([
      this.prisma.vehicle.findMany({
        orderBy: [{ status: 'asc' }, { internalNumber: 'asc' }, { plate: 'asc' }],
      }),
      this.prisma.user.findMany({
        where: { role: 'DRIVER', active: true },
        include: { driverProfile: true },
        orderBy: { fullName: 'asc' },
      }),
      this.busy(window.departureAt, window.arrivalAt, { excludeTripId: window.excludeTripId }),
    ]);
    const vehicleOptions: VehicleOption[] = vehicles.map((v) => ({
      id: v.id,
      plate: v.plate,
      internalNumber: v.internalNumber,
      brand: v.brand,
      model: v.model,
      capacity: v.capacity,
      status: v.status,
      issue:
        vehicleIssue(v) ??
        overlapIssue(busy.byVehicle.get(v.id) ?? [], window.departureAt, window.arrivalAt),
    }));
    const driverOptions: DriverOption[] = drivers.map((d) => ({
      id: d.id,
      fullName: d.fullName,
      licenseExpiresAt: d.driverProfile ? fromDbDate(d.driverProfile.licenseExpiresAt) : null,
      issue:
        driverIssue(d, window.serviceDate) ??
        overlapIssue(busy.byDriver.get(d.id) ?? [], window.departureAt, window.arrivalAt),
    }));
    return { vehicles: vehicleOptions, drivers: driverOptions };
  }

  /**
   * Throws 400 with one detail per field when the vehicle or driver cannot take the trip.
   * Run it inside the transaction that writes the trip.
   */
  async validate(
    window: TripWindow,
    choice: { vehicleId: string | null; driverId: string | null },
    db: Db = this.prisma,
  ): Promise<void> {
    const issues: { path: string[]; message: string }[] = [];
    const busy =
      choice.vehicleId || choice.driverId
        ? await this.busy(
            window.departureAt,
            window.arrivalAt,
            {
              vehicleIds: choice.vehicleId ? [choice.vehicleId] : [],
              driverIds: choice.driverId ? [choice.driverId] : [],
              excludeTripId: window.excludeTripId,
            },
            db,
          )
        : null;

    if (choice.vehicleId) {
      const vehicle = await db.vehicle.findUnique({ where: { id: choice.vehicleId } });
      const issue: AssignmentIssue | null = !vehicle
        ? { code: 'vehicle_inactive', message: 'No encontramos el vehículo.' }
        : (vehicleIssue(vehicle) ??
          overlapIssue(
            busy!.byVehicle.get(vehicle.id) ?? [],
            window.departureAt,
            window.arrivalAt,
          ));
      if (issue) issues.push({ path: ['vehicleId'], message: issue.message });
    }
    if (choice.driverId) {
      const driver = await db.user.findUnique({
        where: { id: choice.driverId },
        include: { driverProfile: true },
      });
      const issue: AssignmentIssue | null = !driver
        ? { code: 'driver_inactive', message: 'No encontramos el conductor.' }
        : (driverIssue(driver, window.serviceDate) ??
          overlapIssue(busy!.byDriver.get(driver.id) ?? [], window.departureAt, window.arrivalAt));
      if (issue) issues.push({ path: ['driverId'], message: issue.message });
    }
    if (issues.length > 0) {
      throw new BadRequestException({
        message: issues.length === 1 ? issues[0]!.message : 'Revisá la asignación.',
        details: issues,
      });
    }
  }
}
