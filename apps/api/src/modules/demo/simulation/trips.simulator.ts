import { Injectable, Logger } from '@nestjs/common';
import { type RequestUser } from '../../../common/auth/auth-user';
import { type Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { BoardingService } from '../../boarding/boarding.service';
import { IncidentsService } from '../../trip-control/incidents.service';
import {
  TripControlService,
  controlInclude,
  stopRows,
} from '../../trip-control/trip-control.service';
import { chance, randomFrom } from '../random';
import { BOARDING_LEAD_MINUTES, type TripPlan, planPassenger, planTrip } from '../trip-plan';
import { actAs } from './act-as';
import { type StepStop, currentStop, lateBy, nextStep } from './trip-steps';

const MINUTE = 60_000;
/** Older boardings are recorded without a scan, which always carries the current time. */
const LIVE_MS = 2 * MINUTE;

const tripInclude = {
  ...controlInclude,
  incidents: { select: { description: true } },
  tickets: {
    where: { status: 'CONFIRMED', boardingStatus: { in: ['PENDING', 'BOARDED'] } },
    select: {
      id: true,
      code: true,
      fromOrder: true,
      toOrder: true,
      boardingStatus: true,
      createdAt: true,
    },
  },
} as const satisfies Prisma.TripInclude;
type ActiveTrip = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

/**
 * Drivers of the demo: board the passengers, start, stop at every terminal, report incidents and
 * finish, each at the time of the trip's plan. What fell due while nobody was looking (a restart,
 * or a visitor who was signed in as that driver) is done with the time it should have had.
 */
@Injectable()
export class TripsSimulator {
  private readonly logger = new Logger(TripsSimulator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly control: TripControlService,
    private readonly boarding: BoardingService,
    private readonly incidents: IncidentsService,
  ) {}

  async tick(now: Date, connected: ReadonlySet<string>): Promise<void> {
    const trips = await this.prisma.trip.findMany({
      where: {
        vehicleId: { not: null },
        driverId: { not: null, notIn: [...connected] },
        OR: [
          { status: 'IN_PROGRESS' },
          {
            status: 'SCHEDULED',
            departureAt: { lte: new Date(+now + BOARDING_LEAD_MINUTES * MINUTE) },
          },
        ],
      },
      include: tripInclude,
      orderBy: { departureAt: 'asc' },
    });
    for (const trip of trips) {
      try {
        await this.drive(trip, now);
      } catch (error) {
        // Somebody changed the trip meanwhile: the next tick sees it as it is.
        this.logger.warn(`Trip ${trip.id}: ${(error as Error).message}`);
      }
    }
  }

  private async drive(trip: ActiveTrip, now: Date): Promise<void> {
    if (trip.route.stops.length < 2) return;
    const driver: RequestUser = { id: trip.driverId!, role: 'DRIVER' };
    const plan = planTrip({
      id: trip.id,
      departureAt: trip.departureAt,
      stops: trip.route.stops,
    });
    const rows = stopRows(trip);
    const stops: StepStop[] = rows.map((s) => ({ ...s }));
    const idOf = (order: number) => rows.find((s) => s.stopOrder === order)!.routeStopId;
    let status = trip.status;

    for (;;) {
      const step = nextStep(plan, status, stops);
      const due = step !== null && step.at <= now;
      const until = due ? step.at : now;
      await this.movePassengers(trip, plan, stops, driver, until, now);
      if (status === 'IN_PROGRESS') await this.report(trip, plan, stops, driver, until, idOf);
      if (!due) return;

      const at = step.at.toISOString();
      const stop = stops.find((s) => s.stopOrder === step.stopOrder)!;
      await actAs(driver.id, async () => {
        switch (step.kind) {
          case 'start':
            await this.control.start(trip.id, driver, at);
            break;
          case 'arrive':
            await this.control.arrive(trip.id, idOf(step.stopOrder), driver, at);
            break;
          case 'depart':
            await this.control.depart(trip.id, idOf(step.stopOrder), driver, at);
            break;
          case 'finish':
            await this.control.finish(trip.id, driver, at);
        }
      });
      if (step.kind === 'finish') return;
      if (step.kind === 'start') {
        status = 'IN_PROGRESS';
        stop.actualArrival = step.at;
      }
      if (step.kind === 'arrive') stop.actualArrival = step.at;
      else stop.actualDeparture = step.at;
    }
  }

  /** Passengers of the current stop get on, and the ones who reached their stop get off. */
  private async movePassengers(
    trip: ActiveTrip,
    plan: TripPlan,
    stops: readonly StepStop[],
    driver: RequestUser,
    until: Date,
    now: Date,
  ): Promise<void> {
    const current = currentStop(stops);
    const late = lateBy(plan, stops);
    const started = current.actualArrival !== null;
    for (const ticket of trip.tickets) {
      const planned = planPassenger(plan, ticket);
      const boards = ticket.boardingStatus === 'PENDING';
      let at: Date;
      if (boards) {
        if (!planned.boardedAt || current.actualDeparture) continue;
        if (ticket.fromOrder !== current.stopOrder) continue;
        // Somebody who bought at the last minute gets on after paying.
        at = new Date(Math.max(+planned.boardedAt + late, +ticket.createdAt));
      } else {
        if (!started || ticket.toOrder > current.stopOrder) continue;
        // Boarded by a real driver although the plan had them missing.
        at = new Date(+(planned.alightedAt ?? current.actualArrival!) + late);
      }
      if (at > until) continue;
      try {
        await actAs(driver.id, async () => {
          if (boards && +now - +at < LIVE_MS && chance(randomFrom(`${ticket.id}:scan`), 0.85)) {
            const input = { qr: ticket.code, stopOrder: current.stopOrder };
            await this.boarding.scan(trip.id, driver, input);
          }
          await this.boarding.setBoarding(ticket.code, driver, {
            status: boards ? 'BOARDED' : 'ALIGHTED',
            ...(boards ? { stopOrder: current.stopOrder } : {}),
            occurredAt: at.toISOString(),
          });
        });
        ticket.boardingStatus = boards ? 'BOARDED' : 'ALIGHTED';
      } catch (error) {
        this.logger.debug(`Ticket ${ticket.code}: ${(error as Error).message}`);
      }
    }
  }

  private async report(
    trip: ActiveTrip,
    plan: TripPlan,
    stops: readonly StepStop[],
    driver: RequestUser,
    until: Date,
    idOf: (order: number) => string,
  ): Promise<void> {
    const late = lateBy(plan, stops);
    for (const incident of plan.incidents) {
      const at = new Date(+incident.reportedAt + late);
      const reported = trip.incidents.some((i) => i.description === incident.description);
      if (at > until || reported) continue;
      await actAs(driver.id, () =>
        this.incidents.create(trip.id, driver, {
          type: incident.type,
          description: incident.description,
          delayMinutes: incident.delayMinutes ?? undefined,
          routeStopId: idOf(incident.stopOrder),
          fileIds: [],
          occurredAt: at.toISOString(),
        }),
      );
      trip.incidents.push({ description: incident.description });
    }
  }
}
