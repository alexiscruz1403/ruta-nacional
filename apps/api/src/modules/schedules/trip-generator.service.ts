import { ConflictException, Injectable } from '@nestjs/common';
import {
  type GenerateTripsCount,
  type GenerateTripsInput,
  type GenerateTripsResult,
  type ScheduleTimes,
  expandSchedule,
  rangesOverlap,
} from '@boleteria/shared';
import { isExclusionViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AssignmentService, type Busy } from '../trips/assignment.service';
import {
  ASSIGNMENT_TAKEN,
  type BusyTrip,
  addMinutes,
  driverIssue,
  fromDbDate,
  fromDbTime,
  toDbDate,
  vehicleIssue,
} from '../trips/trip-rules';

const scheduleInclude = {
  route: {
    include: {
      line: { select: { code: true } },
      stops: { orderBy: { stopOrder: 'desc' }, take: 1 },
      _count: { select: { stops: true } },
    },
  },
  defaultVehicle: true,
  defaultDriver: { include: { driverProfile: true } },
} as const satisfies Prisma.ScheduleInclude;
type ScheduleRow = Prisma.ScheduleGetPayload<{ include: typeof scheduleInclude }>;

export function scheduleTimes(s: {
  firstDeparture: Date;
  lastDeparture: Date | null;
  frequencyMinutes: number | null;
  daysOfWeek: number;
  validFrom: Date;
  validTo: Date;
}): ScheduleTimes {
  return {
    firstDeparture: fromDbTime(s.firstDeparture),
    lastDeparture: s.lastDeparture ? fromDbTime(s.lastDeparture) : null,
    frequencyMinutes: s.frequencyMinutes,
    daysOfWeek: s.daysOfWeek,
    validFrom: fromDbDate(s.validFrom),
    validTo: fromDbDate(s.validTo),
  };
}

export interface NewTrip {
  scheduleId: string;
  routeId: string;
  serviceDate: string;
  departureAt: Date;
  arrivalAt: Date;
  vehicleId: string | null;
  driverId: string | null;
}

/**
 * Takes the default vehicle and driver when they are fit for the trip and free, counting the
 * trips already in the database and the ones of the same batch. Otherwise the trip is left
 * without them, to be assigned by hand.
 */
export function assignDefaults(
  trip: Omit<NewTrip, 'vehicleId' | 'driverId'>,
  schedule: Pick<ScheduleRow, 'defaultVehicle' | 'defaultDriver'>,
  busy: Busy,
  lineCode: string,
): NewTrip {
  const free = (list: BusyTrip[] | undefined) =>
    !(list ?? []).some((b) =>
      rangesOverlap(b.departureAt, b.arrivalAt, trip.departureAt, trip.arrivalAt),
    );
  const taken: BusyTrip = {
    id: 'new',
    departureAt: trip.departureAt,
    arrivalAt: trip.arrivalAt,
    lineCode,
  };
  const v = schedule.defaultVehicle;
  const vehicleId = v && !vehicleIssue(v) && free(busy.byVehicle.get(v.id)) ? v.id : null;
  const d = schedule.defaultDriver;
  const driverId =
    d && !driverIssue(d, trip.serviceDate) && free(busy.byDriver.get(d.id)) ? d.id : null;
  if (vehicleId) busy.byVehicle.set(vehicleId, [...(busy.byVehicle.get(vehicleId) ?? []), taken]);
  if (driverId) busy.byDriver.set(driverId, [...(busy.byDriver.get(driverId) ?? []), taken]);
  return { ...trip, vehicleId, driverId };
}

const emptyCount = (): GenerateTripsCount => ({ created: 0, existing: 0, unassigned: 0 });

/**
 * Turns schedules into concrete trips (SPEC RF12). Idempotent: UNIQUE (schedule_id,
 * departure_at) plus skipDuplicates means a second run creates nothing new.
 */
@Injectable()
export class TripGeneratorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assignment: AssignmentService,
  ) {}

  /** Pass `tx` to run inside a caller's transaction (schedule edits that rebuild trips). */
  async generate(
    input: GenerateTripsInput,
    tx?: Prisma.TransactionClient,
  ): Promise<GenerateTripsResult> {
    if (tx) return this.run(input, tx);
    try {
      return await this.prisma.$transaction((t) => this.run(input, t), { timeout: 60_000 });
    } catch (error) {
      if (isExclusionViolation(error)) throw new ConflictException(ASSIGNMENT_TAKEN);
      throw error;
    }
  }

  private async run(
    input: GenerateTripsInput,
    tx: Prisma.TransactionClient,
  ): Promise<GenerateTripsResult> {
    const now = new Date();
    const schedules = await tx.schedule.findMany({
      where: { id: { in: input.scheduleIds }, active: true },
      include: scheduleInclude,
      orderBy: { firstDeparture: 'asc' },
    });

    // Planned departures per schedule, without the past ones.
    const planned = schedules
      .filter((s) => s.route.active && s.route._count.stops >= 2)
      .flatMap((s) => {
        const duration = s.route.stops[0]!.minutesFromStart;
        return expandSchedule(scheduleTimes(s), input.from, input.to)
          .filter((p) => p.departureAt > now)
          .map((p) => ({
            schedule: s,
            trip: {
              scheduleId: s.id,
              routeId: s.routeId,
              serviceDate: p.serviceDate,
              departureAt: p.departureAt,
              arrivalAt: addMinutes(p.departureAt, duration),
            },
          }));
      })
      .sort((a, b) => a.trip.departureAt.getTime() - b.trip.departureAt.getTime());

    const counts = new Map(schedules.map((s) => [s.id, emptyCount()]));
    const result = (): GenerateTripsResult => {
      const perSchedule = [...counts].map(([scheduleId, c]) => ({ scheduleId, ...c }));
      const sum = (k: keyof GenerateTripsCount) => perSchedule.reduce((n, c) => n + c[k], 0);
      return {
        from: input.from,
        to: input.to,
        dryRun: input.dryRun,
        created: sum('created'),
        existing: sum('existing'),
        unassigned: sum('unassigned'),
        schedules: perSchedule,
      };
    };
    if (planned.length === 0) return result();

    const first = planned[0]!.trip.departureAt;
    const lastArrival = new Date(Math.max(...planned.map((p) => p.trip.arrivalAt.getTime())));

    const existing = await tx.trip.findMany({
      where: {
        scheduleId: { in: schedules.map((s) => s.id) },
        departureAt: { gte: first, lte: planned.at(-1)!.trip.departureAt },
      },
      select: { scheduleId: true, departureAt: true },
    });
    const existingKeys = new Set(
      existing.map((e) => `${e.scheduleId}|${e.departureAt.toISOString()}`),
    );
    const vehicleIds = [
      ...new Set(schedules.flatMap((s) => (s.defaultVehicleId ? [s.defaultVehicleId] : []))),
    ];
    const driverIds = [
      ...new Set(schedules.flatMap((s) => (s.defaultDriverId ? [s.defaultDriverId] : []))),
    ];
    const busy = await this.assignment.busy(first, lastArrival, { vehicleIds, driverIds }, tx);

    const toCreate: NewTrip[] = [];
    for (const { schedule, trip } of planned) {
      const count = counts.get(schedule.id)!;
      if (existingKeys.has(`${trip.scheduleId}|${trip.departureAt.toISOString()}`)) {
        count.existing++;
        continue;
      }
      const assigned = assignDefaults(trip, schedule, busy, schedule.route.line.code);
      count.created++;
      if (!assigned.vehicleId || !assigned.driverId) count.unassigned++;
      toCreate.push(assigned);
    }
    if (!input.dryRun && toCreate.length > 0) {
      await tx.trip.createMany({
        data: toCreate.map((t) => ({ ...t, serviceDate: toDbDate(t.serviceDate) })),
        skipDuplicates: true,
      });
    }
    return result();
  }
}
