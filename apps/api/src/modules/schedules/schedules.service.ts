import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateScheduleInput,
  type GenerateTripsInput,
  type GenerateTripsResult,
  type ListSchedulesQuery,
  type Paginated,
  type Schedule,
  type UpdateScheduleInput,
  dateInBuenosAires,
  expandSchedule,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isExclusionViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ASSIGNMENT_TAKEN, fromDbDate, fromDbTime, toDbDate, toDbTime } from '../trips/trip-rules';
import { TripGeneratorService, scheduleTimes } from './trip-generator.service';
import { AuditService } from '../audit/audit.service';

/** Fields of a schedule the audit log compares, as the web shows them. */
const SCHEDULE_AUDIT_FIELDS = [
  'firstDeparture',
  'lastDeparture',
  'frequencyMinutes',
  'daysOfWeek',
  'validFrom',
  'validTo',
  'defaultVehicleLabel',
  'defaultDriverName',
  'active',
] as const;

function scheduleMeta(s: Schedule) {
  return { lineCode: s.lineCode, direction: s.direction, firstDeparture: s.firstDeparture };
}

const include = {
  route: {
    include: {
      line: true,
      stops: { orderBy: { stopOrder: 'asc' }, include: { stop: { select: { city: true } } } },
    },
  },
  defaultVehicle: true,
  defaultDriver: true,
} as const satisfies Prisma.ScheduleInclude;
type ScheduleRow = Prisma.ScheduleGetPayload<{ include: typeof include }>;

function toSchedule(s: ScheduleRow, generatedUntil: Date | null): Schedule {
  const stops = s.route.stops;
  const first = stops[0];
  const last = stops.at(-1);
  const v = s.defaultVehicle;
  return {
    id: s.id,
    routeId: s.routeId,
    routeName: s.route.name,
    direction: s.route.direction,
    lineId: s.route.lineId,
    lineCode: s.route.line.code,
    lineName: s.route.line.name,
    origin: first?.stop.city ?? null,
    destination: last && last !== first ? last.stop.city : null,
    durationMinutes: last && last !== first ? last.minutesFromStart : null,
    kind: s.frequencyMinutes ? 'FREQUENCY' : 'FIXED',
    firstDeparture: fromDbTime(s.firstDeparture),
    lastDeparture: s.lastDeparture ? fromDbTime(s.lastDeparture) : null,
    frequencyMinutes: s.frequencyMinutes,
    daysOfWeek: s.daysOfWeek,
    validFrom: fromDbDate(s.validFrom),
    validTo: fromDbDate(s.validTo),
    defaultVehicleId: s.defaultVehicleId,
    defaultVehicleLabel: v
      ? v.internalNumber
        ? `Int. ${v.internalNumber} · ${v.plate}`
        : v.plate
      : null,
    defaultDriverId: s.defaultDriverId,
    defaultDriverName: s.defaultDriver?.fullName ?? null,
    active: s.active,
    generatedUntil: generatedUntil ? fromDbDate(generatedUntil) : null,
  };
}

type ScheduleData = Omit<CreateScheduleInput, 'routeId' | 'kind'>;

const toData = (input: ScheduleData) => ({
  firstDeparture: toDbTime(input.firstDeparture),
  lastDeparture: input.lastDeparture ? toDbTime(input.lastDeparture) : null,
  frequencyMinutes: input.frequencyMinutes,
  daysOfWeek: input.daysOfWeek,
  validFrom: toDbDate(input.validFrom),
  validTo: toDbDate(input.validTo),
  defaultVehicleId: input.defaultVehicleId,
  defaultDriverId: input.defaultDriverId,
});

const fieldError = (path: string, message: string) =>
  new BadRequestException({ message, details: [{ path: [path], message }] });

@Injectable()
export class SchedulesService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly generator: TripGeneratorService,
  ) {}

  async list(q: ListSchedulesQuery): Promise<Paginated<Schedule>> {
    const where: Prisma.ScheduleWhereInput = {
      ...(q.routeId ? { routeId: q.routeId } : {}),
      ...(q.lineId ? { route: { lineId: q.lineId } } : {}),
      ...(q.active === undefined ? {} : { active: q.active }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.schedule.findMany({
        where,
        include,
        orderBy: [
          { active: 'desc' },
          { route: { line: { code: 'asc' } } },
          { route: { direction: 'asc' } },
          { firstDeparture: 'asc' },
        ],
        ...pageArgs(q),
      }),
      this.prisma.schedule.count({ where }),
    ]);
    const until = await this.generatedUntil(rows.map((r) => r.id));
    return paginated(
      rows.map((r) => toSchedule(r, until.get(r.id) ?? null)),
      total,
      q,
    );
  }

  async get(id: string): Promise<Schedule> {
    const row = await this.find(id);
    const until = await this.generatedUntil([id]);
    return toSchedule(row, until.get(id) ?? null);
  }

  async create(input: CreateScheduleInput): Promise<Schedule> {
    const route = await this.prisma.route.findUnique({
      where: { id: input.routeId },
      include: { _count: { select: { stops: true } } },
    });
    if (!route) throw fieldError('routeId', 'No encontramos el recorrido.');
    if (!route.active || route._count.stops < 2) {
      throw fieldError(
        'routeId',
        'El recorrido tiene que estar activo y tener al menos dos paradas.',
      );
    }
    await this.checkDefaults(input);
    const row = await this.prisma.schedule.create({
      data: { routeId: input.routeId, ...toData(input) },
      include,
    });
    const schedule = toSchedule(row, null);
    await this.audit.record({
      action: 'CREATED',
      entity: 'schedules',
      entityId: row.id,
      meta: scheduleMeta(schedule),
    });
    return schedule;
  }

  /**
   * Changes apply to the trips generated from now on. With `applyToGeneratedTrips`, the future
   * scheduled trips of the schedule are rebuilt up to the last generated day: the ones that no
   * longer match the new times go away, and so do the ones that still carry the old defaults
   * when the defaults changed; then the generator fills the gaps. Trips assigned by hand stay.
   * Trips with tickets (sold, held or even an expired hold) are left as they are.
   */
  async update(id: string, input: UpdateScheduleInput): Promise<Schedule> {
    const current = await this.find(id);
    const before = await this.get(id);
    await this.checkDefaults(input);
    const { applyToGeneratedTrips, active } = input;

    await this.prisma
      .$transaction(
        async (tx) => {
          await tx.schedule.update({
            where: { id },
            data: { ...toData(input), ...(active === undefined ? {} : { active }) },
          });
          if (!applyToGeneratedTrips) return;

          const now = new Date();
          const future = await tx.trip.findMany({
            where: {
              scheduleId: id,
              status: 'SCHEDULED',
              departureAt: { gt: now },
              tickets: { none: {} },
            },
            select: {
              id: true,
              departureAt: true,
              serviceDate: true,
              vehicleId: true,
              driverId: true,
            },
          });
          if (future.length === 0) return;

          const today = dateInBuenosAires(now);
          const until = fromDbDate(
            new Date(Math.max(...future.map((t) => t.serviceDate.getTime()))),
          );
          const planned = new Set(
            expandSchedule(scheduleTimes(toData(input)), today, until).map((p) =>
              p.departureAt.toISOString(),
            ),
          );
          const defaultsChanged =
            current.defaultVehicleId !== input.defaultVehicleId ||
            current.defaultDriverId !== input.defaultDriverId;
          const stale = future.filter(
            (t) =>
              !planned.has(t.departureAt.toISOString()) ||
              (defaultsChanged &&
                t.vehicleId === current.defaultVehicleId &&
                t.driverId === current.defaultDriverId),
          );
          if (stale.length > 0) {
            await tx.trip.deleteMany({ where: { id: { in: stale.map((t) => t.id) } } });
          }
          if (active !== false) {
            await this.generator.generate(
              { scheduleIds: [id], from: today, to: until, dryRun: false },
              tx,
            );
          }
        },
        { timeout: 60_000 },
      )
      .catch((error: unknown) => {
        if (isExclusionViolation(error)) throw new ConflictException(ASSIGNMENT_TAKEN);
        throw error;
      });
    const after = await this.get(id);
    await this.audit.recordChange('schedules', id, before, after, scheduleMeta(after), {
      fields: SCHEDULE_AUDIT_FIELDS,
    });
    return after;
  }

  /** Trips point to their schedule, so it is only deactivated. */
  async deactivate(id: string): Promise<void> {
    const before = await this.get(id);
    await this.prisma.schedule.update({ where: { id }, data: { active: false } });
    await this.audit.recordChange('schedules', id, before, { active: false }, scheduleMeta(before));
  }

  async generate(input: GenerateTripsInput): Promise<GenerateTripsResult> {
    const result = await this.generator.generate(input);
    await this.recordGenerated(result, null);
    return result;
  }

  async generateOne(
    id: string,
    input: Omit<GenerateTripsInput, 'scheduleIds'>,
  ): Promise<GenerateTripsResult> {
    const schedule = await this.find(id);
    if (!schedule.active) {
      throw new BadRequestException('El horario está inactivo: activalo para generar viajes.');
    }
    const result = await this.generator.generate({ ...input, scheduleIds: [id] });
    await this.recordGenerated(result, toSchedule(schedule, null));
    return result;
  }

  /** One entry per generation run that created trips (dry runs are not actions). */
  private async recordGenerated(
    result: GenerateTripsResult,
    schedule: Schedule | null,
  ): Promise<void> {
    if (result.dryRun || result.created === 0) return;
    await this.audit.record({
      action: 'TRIPS_GENERATED',
      entity: 'schedules',
      entityId: schedule?.id ?? null,
      meta: {
        ...(schedule ? scheduleMeta(schedule) : {}),
        from: result.from,
        to: result.to,
        created: result.created,
        unassigned: result.unassigned,
        schedules: result.schedules.length,
      },
    });
  }

  /** The defaults have to exist; whether they are fit for each trip is decided per trip. */
  private async checkDefaults(input: {
    defaultVehicleId: string | null;
    defaultDriverId: string | null;
  }): Promise<void> {
    if (input.defaultVehicleId) {
      const vehicle = await this.prisma.vehicle.findUnique({
        where: { id: input.defaultVehicleId },
      });
      if (!vehicle) throw fieldError('defaultVehicleId', 'No encontramos el vehículo.');
    }
    if (input.defaultDriverId) {
      const driver = await this.prisma.user.findUnique({ where: { id: input.defaultDriverId } });
      if (driver?.role !== 'DRIVER') {
        throw fieldError('defaultDriverId', 'No encontramos el conductor.');
      }
    }
  }

  private async generatedUntil(ids: string[]): Promise<Map<string, Date>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.trip.groupBy({
      by: ['scheduleId'],
      where: { scheduleId: { in: ids } },
      _max: { serviceDate: true },
    });
    return new Map(
      rows.flatMap((r) =>
        r.scheduleId && r._max.serviceDate ? [[r.scheduleId, r._max.serviceDate]] : [],
      ),
    );
  }

  private async find(id: string): Promise<ScheduleRow> {
    const row = await this.prisma.schedule.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException('No encontramos el horario.');
    return row;
  }
}
