import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  RT,
  type TripControlResult,
  type TripStatusEvent,
  type TripTimeline,
  boardingWindow,
  buildTimeline,
  lastReachedStop,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { addMinutes } from '../trips/trip-rules';
import { AuditService } from '../audit/audit.service';
import { eventTime } from './event-time';

const TRIP_NOT_FOUND = 'No encontramos el viaje.';

export const controlInclude = {
  route: {
    include: { line: true, stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } } },
  },
  stopEvents: true,
} as const satisfies Prisma.TripInclude;
export type ControlTrip = Prisma.TripGetPayload<{ include: typeof controlInclude }>;

type Tx = Prisma.TransactionClient;

function controlMeta(trip: ControlTrip) {
  const stops = trip.route.stops;
  return {
    lineCode: trip.route.line.code,
    departureAt: trip.departureAt.toISOString(),
    origin: stops[0]?.stop.city ?? null,
    destination: stops.at(-1)?.stop.city ?? null,
  };
}

/** Route stops of the trip joined with their recorded events, in order. */
export function stopRows(trip: ControlTrip) {
  return trip.route.stops.map((rs) => {
    const event = trip.stopEvents.find((e) => e.routeStopId === rs.id);
    const scheduledArrival =
      event?.scheduledArrival ?? addMinutes(trip.departureAt, rs.minutesFromStart);
    return {
      routeStopId: rs.id,
      stopOrder: rs.stopOrder,
      name: rs.stop.name,
      city: rs.stop.city,
      scheduledArrival,
      scheduledDeparture: addMinutes(scheduledArrival, rs.dwellMinutes),
      actualArrival: event?.actualArrival ?? null,
      actualDeparture: event?.actualDeparture ?? null,
      skipped: event?.skipped ?? false,
    };
  });
}

export function timelineOf(trip: ControlTrip, now = new Date()): TripTimeline {
  return buildTimeline(trip, stopRows(trip), now);
}

/** Stop the bus is at or last left, for the passenger list (null before starting). */
export function currentStopOrder(trip: ControlTrip): number | null {
  if (trip.status !== 'IN_PROGRESS' && trip.status !== 'FINISHED') return null;
  return lastReachedStop(stopRows(trip))?.stopOrder ?? null;
}

/**
 * Trip control (SPEC §7, Embarque y control de viaje): start, arrive at and leave each stop,
 * finish. Every change locks the trip row, so two devices acting at once are serialized and the
 * second one sees the state the first left (409 if its action no longer applies).
 */
@Injectable()
export class TripControlService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly events: EventEmitter2,
  ) {}

  async timeline(id: string, user: RequestUser): Promise<TripTimeline> {
    return timelineOf(await this.load(this.prisma, id, user));
  }

  /** SCHEDULED → IN_PROGRESS. Leaving the first stop: who did not get on there is a no show. */
  start(id: string, user: RequestUser, occurredAt?: string): Promise<TripControlResult> {
    return this.change(id, user, occurredAt, async (tx, trip, now) => {
      if (trip.status !== 'SCHEDULED') throw new ConflictException(statusMessage(trip.status));
      if (!trip.vehicleId || !trip.driverId) {
        throw new ConflictException('Asigná vehículo y conductor antes de iniciar el viaje.');
      }
      const { opensAt, closesAt } = boardingWindow(trip);
      if (now < opensAt) {
        throw new ConflictException('Podés iniciar el viaje desde 2 horas antes de la salida.');
      }
      if (now > closesAt) {
        throw new ConflictException('Ya pasó el horario de este viaje: no se puede iniciar.');
      }
      const rows = stopRows(trip);
      const first = rows[0]!;
      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'IN_PROGRESS', actualDepartureAt: now },
      });
      await tx.tripStopEvent.createMany({
        data: rows.map((s) => ({
          tripId: trip.id,
          routeStopId: s.routeStopId,
          scheduledArrival: s.scheduledArrival,
          ...(s === first ? { actualArrival: now, actualDeparture: now } : {}),
        })),
        skipDuplicates: true,
      });
      const noShow = await this.noShowAt(tx, trip.id, first.stopOrder);
      await this.audit.record(
        {
          action: 'STARTED',
          entity: 'trips',
          entityId: trip.id,
          meta: { ...controlMeta(trip), noShow },
        },
        tx,
      );
      return noShow;
    });
  }

  /** "Llegué a Y": the next stop, or a later one (the ones in between are skipped). */
  arrive(
    id: string,
    routeStopId: string,
    user: RequestUser,
    occurredAt?: string,
  ): Promise<TripControlResult> {
    return this.change(id, user, occurredAt, async (tx, trip, now) => {
      this.assertInProgress(trip);
      const rows = stopRows(trip);
      const target = this.stopOf(rows, routeStopId);
      const current = lastReachedStop(rows)!;
      if (target.stopOrder <= current.stopOrder) {
        throw new ConflictException(`Ya pasaste por ${target.name}.`);
      }
      if (!current.actualDeparture) {
        throw new ConflictException(`Primero marcá la salida de ${current.name}.`);
      }
      const skipped = rows.filter(
        (s) => s.stopOrder > current.stopOrder && s.stopOrder < target.stopOrder,
      );
      if (skipped.length) {
        await tx.tripStopEvent.updateMany({
          where: { tripId: trip.id, routeStopId: { in: skipped.map((s) => s.routeStopId) } },
          data: { skipped: true },
        });
      }
      await tx.tripStopEvent.update({
        where: { tripId_routeStopId: { tripId: trip.id, routeStopId } },
        data: { actualArrival: now },
      });
      if (target === rows.at(-1)) {
        await tx.trip.update({ where: { id: trip.id }, data: { actualArrivalAt: now } });
      }
      return 0;
    });
  }

  /** "Salir de X": who was to get on there and did not becomes a no show. */
  depart(
    id: string,
    routeStopId: string,
    user: RequestUser,
    occurredAt?: string,
  ): Promise<TripControlResult> {
    return this.change(id, user, occurredAt, async (tx, trip, now) => {
      this.assertInProgress(trip);
      const rows = stopRows(trip);
      const target = this.stopOf(rows, routeStopId);
      const current = lastReachedStop(rows)!;
      if (target === rows.at(-1)) {
        throw new ConflictException('Es la última parada: finalizá el viaje.');
      }
      if (target.stopOrder !== current.stopOrder || !target.actualArrival) {
        throw new ConflictException(`Primero marcá la llegada a ${target.name}.`);
      }
      if (target.actualDeparture) throw new ConflictException(`Ya saliste de ${target.name}.`);
      await tx.tripStopEvent.update({
        where: { tripId_routeStopId: { tripId: trip.id, routeStopId } },
        data: { actualDeparture: now },
      });
      return this.noShowAt(tx, trip.id, target.stopOrder);
    });
  }

  /** IN_PROGRESS → FINISHED; every passenger still pending is a no show. */
  finish(id: string, user: RequestUser, occurredAt?: string): Promise<TripControlResult> {
    return this.change(id, user, occurredAt, async (tx, trip, now) => {
      this.assertInProgress(trip);
      await tx.trip.update({
        where: { id: trip.id },
        data: { status: 'FINISHED', actualArrivalAt: trip.actualArrivalAt ?? now },
      });
      const { count } = await tx.ticket.updateMany({
        where: { tripId: trip.id, status: 'CONFIRMED', boardingStatus: 'PENDING' },
        data: { boardingStatus: 'NO_SHOW' },
      });
      await this.audit.record(
        {
          action: 'FINISHED',
          entity: 'trips',
          entityId: trip.id,
          meta: { ...controlMeta(trip), noShow: count },
        },
        tx,
      );
      return count;
    });
  }

  /** Loads the trip with the access rule of the driver (only the assigned ones, else 404). */
  async load(db: Tx | PrismaService, id: string, user: RequestUser): Promise<ControlTrip> {
    const trip = await db.trip.findUnique({ where: { id }, include: controlInclude });
    if (!trip || (user.role === 'DRIVER' && trip.driverId !== user.id)) {
      throw new NotFoundException(TRIP_NOT_FOUND);
    }
    return trip;
  }

  private async change(
    id: string,
    user: RequestUser,
    occurredAt: string | undefined,
    apply: (tx: Tx, trip: ControlTrip, now: Date) => Promise<number>,
  ): Promise<TripControlResult> {
    const { trip, noShow } = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM trips WHERE id = ${id}::uuid FOR UPDATE`;
      const current = await this.load(tx, id, user);
      // A replayed action keeps the time it happened (the driver's queue without signal).
      const now = eventTime(occurredAt, current);
      const noShow = await apply(tx, current, now);
      return { trip: await this.load(tx, id, user), noShow };
    });
    const timeline = timelineOf(trip);
    const event: TripStatusEvent = {
      tripId: trip.id,
      status: trip.status,
      currentStop: timeline.currentStopOrder,
      delayMinutes: timeline.delayMinutes,
    };
    this.events.emit(RT.tripStatus, event);
    return { timeline, noShow };
  }

  private async noShowAt(tx: Tx, tripId: string, stopOrder: number): Promise<number> {
    const { count } = await tx.ticket.updateMany({
      where: { tripId, status: 'CONFIRMED', boardingStatus: 'PENDING', fromOrder: stopOrder },
      data: { boardingStatus: 'NO_SHOW' },
    });
    return count;
  }

  private assertInProgress(trip: ControlTrip): void {
    if (trip.status !== 'IN_PROGRESS') throw new ConflictException(statusMessage(trip.status));
  }

  private stopOf(rows: ReturnType<typeof stopRows>, routeStopId: string) {
    const stop = rows.find((s) => s.routeStopId === routeStopId);
    if (!stop) throw new BadRequestException('Esa parada no es del recorrido.');
    return stop;
  }
}

function statusMessage(status: ControlTrip['status']): string {
  switch (status) {
    case 'SCHEDULED':
      return 'El viaje todavía no empezó.';
    case 'IN_PROGRESS':
      return 'El viaje ya está en curso.';
    case 'FINISHED':
      return 'El viaje ya terminó.';
    case 'CANCELLED':
      return 'El viaje está cancelado.';
  }
}
