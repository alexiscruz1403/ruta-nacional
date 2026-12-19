import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type AssignTripInput,
  type AssignmentOptions,
  type CancelTripInput,
  type CreateTripInput,
  type DriverTrip,
  type ListTripsQuery,
  type Paginated,
  type TripDetail,
  type TripSales,
  type TripSummary,
  BOARDING_WINDOW_MINUTES,
  addDays,
  dateInBuenosAires,
  sumMoney,
  zonedToUtc,
  diffOf,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isExclusionViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RefundsService } from '../payments/refunds.service';
import { AssignmentService, type TripWindow } from './assignment.service';
import {
  ASSIGNMENT_TAKEN,
  type TripRow,
  addMinutes,
  fromDbDate,
  toDbDate,
  toTripDetail,
  toTripSummary,
  tripInclude,
} from './trip-rules';
import { AuditService } from '../audit/audit.service';

const NOT_FOUND = 'No encontramos el viaje.';

/** Days ahead that the driver sees in "Mis viajes". */
const DRIVER_DAYS_AHEAD = 7;

/** What a sentence about a trip needs: "Viaje L2 del 08/12 a las 09:00". */
export function tripMeta(
  t: Pick<TripDetail, 'lineCode' | 'departureAt' | 'origin' | 'destination'>,
) {
  return {
    lineCode: t.lineCode,
    departureAt: t.departureAt,
    origin: t.origin,
    destination: t.destination,
  };
}

/** Vehicle and driver as people read them (plate and internal number, full name). */
function assignmentOf(t: TripDetail): { vehicle: string | null; driver: string | null } {
  return {
    vehicle: t.vehicle
      ? t.vehicle.internalNumber
        ? `${t.vehicle.plate} (interno ${t.vehicle.internalNumber})`
        : t.vehicle.plate
      : null,
    driver: t.driver?.fullName ?? null,
  };
}

@Injectable()
export class TripsService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly assignment: AssignmentService,
    private readonly refunds: RefundsService,
  ) {}

  async list(q: ListTripsQuery): Promise<Paginated<TripSummary>> {
    const where: Prisma.TripWhereInput = {
      ...(q.from || q.to
        ? {
            serviceDate: {
              ...(q.from ? { gte: toDbDate(q.from) } : {}),
              ...(q.to ? { lte: toDbDate(q.to) } : {}),
            },
          }
        : {}),
      ...(q.routeId ? { routeId: q.routeId } : {}),
      ...(q.lineId ? { route: { lineId: q.lineId } } : {}),
      ...(q.scheduleId ? { scheduleId: q.scheduleId } : {}),
      ...(q.driverId ? { driverId: q.driverId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.unassigned === true ? { OR: [{ vehicleId: null }, { driverId: null }] } : {}),
      ...(q.unassigned === false ? { vehicleId: { not: null }, driverId: { not: null } } : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.trip.findMany({
        where,
        include: tripInclude,
        orderBy: [{ departureAt: 'asc' }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.trip.count({ where }),
    ]);
    return paginated(rows.map(toTripSummary), total, q);
  }

  /** Drivers only see the trips assigned to them; any other one is a 404. */
  async get(id: string, user: RequestUser): Promise<TripDetail> {
    const trip = await this.find(id);
    if (user.role === 'DRIVER' && trip.driverId !== user.id) throw new NotFoundException(NOT_FOUND);
    return toTripDetail(trip);
  }

  /** Extra trip outside the schedules (SPEC §7, POST /trips). */
  async create(input: CreateTripInput): Promise<TripDetail> {
    const route = await this.prisma.route.findUnique({
      where: { id: input.routeId },
      include: {
        stops: { orderBy: { stopOrder: 'desc' }, take: 1 },
        _count: { select: { stops: true } },
      },
    });
    if (!route) throw new NotFoundException('No encontramos el recorrido.');
    if (!route.active || route._count.stops < 2) {
      throw new BadRequestException({
        message: 'El recorrido tiene que estar activo y tener al menos dos paradas.',
        details: [{ path: ['routeId'], message: 'Elegí un recorrido activo con paradas.' }],
      });
    }
    const departureAt = zonedToUtc(input.date, input.time);
    if (departureAt <= new Date()) {
      throw new BadRequestException({
        message: 'La salida tiene que ser en el futuro.',
        details: [{ path: ['time'], message: 'La salida tiene que ser en el futuro.' }],
      });
    }
    const window: TripWindow = {
      departureAt,
      arrivalAt: addMinutes(departureAt, route.stops[0]!.minutesFromStart),
      serviceDate: input.date,
    };
    const choice = { vehicleId: input.vehicleId, driverId: input.driverId };
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await this.assignment.validate(window, choice, tx);
        return tx.trip.create({
          data: {
            routeId: route.id,
            serviceDate: toDbDate(input.date),
            departureAt: window.departureAt,
            arrivalAt: window.arrivalAt,
            ...choice,
          },
          include: tripInclude,
        });
      });
      const detail = toTripDetail(row);
      await this.audit.record({
        action: 'CREATED',
        entity: 'trips',
        entityId: row.id,
        meta: { ...tripMeta(detail), ...assignmentOf(detail) },
      });
      return detail;
    } catch (error) {
      if (isExclusionViolation(error)) throw new ConflictException(ASSIGNMENT_TAKEN);
      throw error;
    }
  }

  async assignmentOptions(id: string): Promise<AssignmentOptions> {
    const trip = await this.find(id);
    return this.assignment.options(this.windowOf(trip));
  }

  async assign(id: string, input: AssignTripInput): Promise<TripDetail> {
    const trip = await this.find(id);
    this.assertEditable(trip);
    if (input.vehicleId !== trip.vehicleId) await this.assertNoActiveTickets(id);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await this.assignment.validate(this.windowOf(trip), input, tx);
        return tx.trip.update({ where: { id }, data: input, include: tripInclude });
      });
      const detail = toTripDetail(row);
      const diff = diffOf(assignmentOf(toTripDetail(trip)), assignmentOf(detail), [
        'vehicle',
        'driver',
      ]);
      if (diff) {
        await this.audit.record({
          action: 'ASSIGNED',
          entity: 'trips',
          entityId: id,
          diff,
          meta: tripMeta(detail),
        });
      }
      return detail;
    } catch (error) {
      if (isExclusionViolation(error)) throw new ConflictException(ASSIGNMENT_TAKEN);
      throw error;
    }
  }

  /** Sold tickets the cancellation would refund (the cancel dialog shows them). */
  async sales(id: string): Promise<TripSales> {
    await this.find(id);
    const tickets = await this.prisma.ticket.findMany({
      where: { tripId: id, status: 'CONFIRMED' },
      select: { purchaseId: true, price: true },
    });
    return {
      purchases: new Set(tickets.map((t) => t.purchaseId)).size,
      tickets: tickets.length,
      total: sumMoney(tickets.map((t) => t.price.toFixed(2))),
    };
  }

  /**
   * Cancelled trips free the vehicle and driver (the EXCLUDE constraints skip them) and the
   * seats on hold: those purchases are cancelled. Every sold ticket is cancelled and refunded in
   * full, and each buyer gets an email with the reason.
   */
  async cancel(id: string, input: CancelTripInput): Promise<TripDetail> {
    const trip = await this.find(id);
    if (trip.status !== 'SCHEDULED') {
      throw new ConflictException('Solo se pueden cancelar los viajes programados.');
    }
    const [, , row] = await this.prisma.$transaction([
      this.prisma.purchase.updateMany({
        where: { status: 'PENDING_PAYMENT', tickets: { some: { tripId: id } } },
        data: { status: 'CANCELLED' },
      }),
      this.prisma.ticket.updateMany({
        where: { tripId: id, status: 'HELD' },
        data: { status: 'EXPIRED' },
      }),
      this.prisma.trip.update({
        where: { id },
        data: { status: 'CANCELLED', cancelReason: input.reason },
        include: tripInclude,
      }),
    ]);
    // After the trip is CANCELLED: a payment arriving now cannot confirm its seats.
    const refunded = await this.refunds.refundCancelledTrip(id, input.reason);
    const detail = toTripDetail(row);
    await this.audit.record({
      action: 'CANCELLED',
      entity: 'trips',
      entityId: id,
      meta: {
        ...tripMeta(detail),
        reason: input.reason,
        purchases: refunded.purchases,
        refunded: refunded.total,
      },
    });
    return detail;
  }

  /** Trips of the driver from today on, with their passengers (SPEC §7, GET /drivers/me/trips). */
  async forDriver(userId: string): Promise<DriverTrip[]> {
    const today = dateInBuenosAires();
    const rows = await this.prisma.trip.findMany({
      where: {
        driverId: userId,
        // A trip in progress stays until it is finished; one never started, until its boarding
        // window closes.
        OR: [
          { status: 'IN_PROGRESS' },
          {
            status: 'SCHEDULED',
            serviceDate: { gte: toDbDate(today), lte: toDbDate(addDays(today, DRIVER_DAYS_AHEAD)) },
            arrivalAt: { gt: new Date(Date.now() - BOARDING_WINDOW_MINUTES * 60_000) },
          },
        ],
      },
      include: tripInclude,
      orderBy: { departureAt: 'asc' },
    });
    const tickets = await this.prisma.ticket.findMany({
      where: { tripId: { in: rows.map((r) => r.id) }, status: 'CONFIRMED' },
      select: { tripId: true, fromOrder: true, boardingStatus: true },
    });
    return rows.map((row) => {
      const own = tickets.filter((t) => t.tripId === row.id);
      const first = row.route.stops[0]?.stopOrder;
      return {
        ...toTripSummary(row),
        sold: own.length,
        boardingFirst: own.filter((t) => t.fromOrder === first).length,
        boarded: own.filter((t) => t.boardingStatus === 'BOARDED').length,
      };
    });
  }

  private windowOf(trip: TripRow): TripWindow {
    return {
      departureAt: trip.departureAt,
      arrivalAt: trip.arrivalAt,
      serviceDate: fromDbDate(trip.serviceDate),
      excludeTripId: trip.id,
    };
  }

  private assertEditable(trip: TripRow): void {
    if (trip.status !== 'SCHEDULED') {
      throw new ConflictException('Solo se puede asignar un viaje programado.');
    }
    if (trip.departureAt <= new Date()) {
      throw new ConflictException('El viaje ya salió: no se puede cambiar la asignación.');
    }
  }

  /** Seats are numbers of the vehicle's layout: a trip with tickets keeps its vehicle. */
  private async assertNoActiveTickets(tripId: string): Promise<void> {
    const count = await this.prisma.ticket.count({
      where: {
        tripId,
        OR: [{ status: 'CONFIRMED' }, { status: 'HELD', holdExpiresAt: { gt: new Date() } }],
      },
    });
    if (count > 0) {
      throw new ConflictException(
        'El viaje tiene asientos vendidos o reservados: no se puede cambiar el vehículo.',
      );
    }
  }

  private async find(id: string): Promise<TripRow> {
    const row = await this.prisma.trip.findUnique({ where: { id }, include: tripInclude });
    if (!row) throw new NotFoundException(NOT_FOUND);
    return row;
  }
}
