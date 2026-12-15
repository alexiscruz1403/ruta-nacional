import { z } from 'zod';
import { uuidSchema } from './common';
import { paginationQuerySchema } from './pagination';
import { type RouteDirection } from './routes';
import {
  addDays,
  dateSchema,
  daysBetween,
  minutesToTime,
  timeSchema,
  timeToMinutes,
  weekdayOf,
  zonedToUtc,
} from './time';

// ─── Days of the week (bit mask, Monday = 1 … Sunday = 64) ─────────────────────

export const WEEKDAYS = [
  { short: 'L', name: 'Lunes' },
  { short: 'M', name: 'Martes' },
  { short: 'X', name: 'Miércoles' },
  { short: 'J', name: 'Jueves' },
  { short: 'V', name: 'Viernes' },
  { short: 'S', name: 'Sábado' },
  { short: 'D', name: 'Domingo' },
] as const;

export const ALL_DAYS_MASK = 127;
export const WORKDAYS_MASK = 31;
export const WEEKEND_MASK = 96;

/** Bit of an ISO weekday (Monday = 0). */
export const dayBit = (weekday: number) => 1 << weekday;

export function hasDay(mask: number, weekday: number): boolean {
  return (mask & dayBit(weekday)) !== 0;
}

export function toggleDay(mask: number, weekday: number): number {
  return mask ^ dayBit(weekday);
}

/** "Todos los días", "Lunes a viernes", "Sáb y dom" or the letters ("L X V"). */
export function describeDays(mask: number): string {
  if (mask === ALL_DAYS_MASK) return 'Todos los días';
  if (mask === WORKDAYS_MASK) return 'Lunes a viernes';
  if (mask === WEEKEND_MASK) return 'Sáb y dom';
  return WEEKDAYS.filter((_, i) => hasDay(mask, i))
    .map((d) => d.short)
    .join(' ');
}

// ─── Schedules ────────────────────────────────────────────────────────────────

export const SCHEDULE_KINDS = ['FIXED', 'FREQUENCY'] as const;
export type ScheduleKind = (typeof SCHEDULE_KINDS)[number];
export const SCHEDULE_KIND_LABELS: Record<ScheduleKind, string> = {
  FIXED: 'Salida fija',
  FREQUENCY: 'Frecuencia',
};

export const MIN_FREQUENCY_MINUTES = 5;
export const MAX_FREQUENCY_MINUTES = 1440;
/** The generator and the validity of a schedule work in ranges of at most this many days. */
export const MAX_GENERATION_DAYS = 90;

const nullableId = z.preprocess(
  (v) => (v === '' ? null : v),
  uuidSchema.nullable().optional().default(null),
);

const nullableTime = z.preprocess(
  (v) => (v === '' ? null : v),
  timeSchema('la última salida').nullable().optional().default(null),
);

const frequencySchema = z.preprocess(
  (v) => (v === '' ? null : v),
  z.coerce
    .number({ error: 'Ingresá cada cuántos minutos sale.' })
    .int('Ingresá minutos enteros.')
    .min(MIN_FREQUENCY_MINUTES, `Como mínimo cada ${MIN_FREQUENCY_MINUTES} minutos.`)
    .max(MAX_FREQUENCY_MINUTES, `Como máximo cada ${MAX_FREQUENCY_MINUTES} minutos.`)
    .nullable()
    .optional()
    .default(null),
);

const scheduleFields = z.object({
  kind: z.enum(SCHEDULE_KINDS, { error: 'Elegí el tipo de horario.' }),
  firstDeparture: timeSchema('la hora de salida'),
  lastDeparture: nullableTime,
  frequencyMinutes: frequencySchema,
  daysOfWeek: z.coerce
    .number()
    .int()
    .min(1, 'Elegí al menos un día.')
    .max(ALL_DAYS_MASK, 'Días inválidos.'),
  validFrom: dateSchema('el inicio de la vigencia'),
  validTo: dateSchema('el fin de la vigencia'),
  defaultVehicleId: nullableId,
  defaultDriverId: nullableId,
});

type ScheduleFields = z.infer<typeof scheduleFields>;

/** Cross field rules shared by create and update. A fixed schedule drops the frequency. */
function refineSchedule<T extends ScheduleFields>(value: T, ctx: z.RefinementCtx): void {
  if (value.validTo < value.validFrom) {
    ctx.addIssue({
      code: 'custom',
      path: ['validTo'],
      message: 'La vigencia tiene que terminar después de empezar.',
    });
  }
  if (value.kind === 'FREQUENCY') {
    if (!value.lastDeparture) {
      ctx.addIssue({
        code: 'custom',
        path: ['lastDeparture'],
        message: 'Ingresá la última salida.',
      });
    } else if (value.lastDeparture === value.firstDeparture) {
      // An earlier last departure is fine: the service runs past midnight.
      ctx.addIssue({
        code: 'custom',
        path: ['lastDeparture'],
        message: 'La última salida tiene que ser distinta de la primera.',
      });
    }
    if (value.frequencyMinutes === null) {
      ctx.addIssue({
        code: 'custom',
        path: ['frequencyMinutes'],
        message: 'Ingresá cada cuántos minutos sale.',
      });
    }
  }
}

function normalizeSchedule<T extends ScheduleFields>(value: T): T {
  return value.kind === 'FIXED' ? { ...value, lastDeparture: null, frequencyMinutes: null } : value;
}

export const createScheduleSchema = scheduleFields
  .extend({ routeId: z.uuid({ error: 'Elegí el recorrido.' }) })
  .superRefine(refineSchedule)
  .transform(normalizeSchedule);
export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;
export type CreateScheduleForm = z.input<typeof createScheduleSchema>;

/** The route of a schedule never changes; the panel always sends the whole schedule. */
export const updateScheduleSchema = scheduleFields
  .extend({
    active: z.boolean().optional(),
    /** Also update the future trips already generated (SPEC §7, PATCH /schedules/:id). */
    applyToGeneratedTrips: z.boolean().default(false),
  })
  .superRefine(refineSchedule)
  .transform(normalizeSchedule);
export type UpdateScheduleInput = z.infer<typeof updateScheduleSchema>;

export const listSchedulesQuerySchema = paginationQuerySchema.extend({
  routeId: uuidSchema.optional(),
  lineId: uuidSchema.optional(),
  active: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListSchedulesQuery = z.infer<typeof listSchedulesQuerySchema>;

export interface Schedule {
  id: string;
  routeId: string;
  routeName: string;
  direction: RouteDirection;
  lineId: string;
  lineCode: string;
  lineName: string;
  origin: string | null;
  destination: string | null;
  /** Minutes from the first to the last stop of the route. */
  durationMinutes: number | null;
  kind: ScheduleKind;
  firstDeparture: string;
  lastDeparture: string | null;
  frequencyMinutes: number | null;
  daysOfWeek: number;
  validFrom: string;
  validTo: string;
  defaultVehicleId: string | null;
  defaultVehicleLabel: string | null;
  defaultDriverId: string | null;
  defaultDriverName: string | null;
  active: boolean;
  /** Last service day with generated trips, or null if none. */
  generatedUntil: string | null;
}

export interface ScheduleTimes {
  firstDeparture: string;
  lastDeparture: string | null;
  frequencyMinutes: number | null;
  daysOfWeek: number;
  validFrom: string;
  validTo: string;
}

type DepartureFields = Pick<ScheduleTimes, 'firstDeparture' | 'lastDeparture' | 'frequencyMinutes'>;

/** A frequency schedule whose last departure is earlier than the first runs past midnight. */
export function crossesMidnight(
  s: Pick<ScheduleTimes, 'firstDeparture' | 'lastDeparture'>,
): boolean {
  return Boolean(s.lastDeparture) && s.lastDeparture! < s.firstDeparture;
}

export interface ServiceDeparture {
  time: string;
  /** The departure falls on the day after the one the service starts. */
  nextDay: boolean;
}

/**
 * Departures of one service day: one for a fixed schedule, every N minutes otherwise. A service
 * that crosses midnight keeps going until the last departure of the next day.
 */
export function departureTimes(s: DepartureFields): ServiceDeparture[] {
  if (!s.lastDeparture || !s.frequencyMinutes) return [{ time: s.firstDeparture, nextDay: false }];
  const last = timeToMinutes(s.lastDeparture) + (crossesMidnight(s) ? 1440 : 0);
  const times: ServiceDeparture[] = [];
  for (let m = timeToMinutes(s.firstDeparture); m <= last; m += s.frequencyMinutes) {
    times.push({ time: minutesToTime(m), nextDay: m >= 1440 });
  }
  return times;
}

export interface PlannedDeparture {
  serviceDate: string;
  time: string;
  departureAt: Date;
}

/**
 * Concrete departures of a schedule that leave between two days, both inclusive (SPEC RF12).
 * The mask and the validity apply to the day the service starts; each trip belongs to the
 * calendar day it leaves, so the early hours of a service that crosses midnight come from the
 * day before. Times are wall clock in Argentina.
 */
export function expandSchedule(s: ScheduleTimes, from: string, to: string): PlannedDeparture[] {
  const firstStart = crossesMidnight(s) ? addDays(from, -1) : from;
  const start = firstStart > s.validFrom ? firstStart : s.validFrom;
  const end = to < s.validTo ? to : s.validTo;
  const times = departureTimes(s);
  const result: PlannedDeparture[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) {
    if (!hasDay(s.daysOfWeek, weekdayOf(day))) continue;
    for (const { time, nextDay } of times) {
      const serviceDate = nextDay ? addDays(day, 1) : day;
      if (serviceDate < from || serviceDate > to) continue;
      result.push({ serviceDate, time, departureAt: zonedToUtc(serviceDate, time) });
    }
  }
  return result;
}

// ─── Trip generator ───────────────────────────────────────────────────────────

/** Range of days of the generator: `to` after `from`, at most MAX_GENERATION_DAYS days. */
function refineRange(v: { from: string; to: string }, ctx: z.RefinementCtx): void {
  if (v.to < v.from) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'La fecha hasta tiene que ser posterior.',
    });
  } else if (daysBetween(v.from, v.to) + 1 > MAX_GENERATION_DAYS) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: `Generá como máximo ${MAX_GENERATION_DAYS} días por vez.`,
    });
  }
}

const rangeFields = {
  from: dateSchema('la fecha desde'),
  to: dateSchema('la fecha hasta'),
  /** Only count what would be created (preview). */
  dryRun: z.boolean().default(false),
};

export const generateTripsSchema = z
  .object({
    scheduleIds: z.array(uuidSchema).min(1, 'Elegí al menos un horario.').max(200),
    ...rangeFields,
  })
  .superRefine(refineRange);
export type GenerateTripsInput = z.infer<typeof generateTripsSchema>;

/** Body of the single schedule endpoint of the SPEC (`POST /schedules/:id/generate-trips`). */
export const generateScheduleTripsSchema = z.object(rangeFields).superRefine(refineRange);
export type GenerateScheduleTripsInput = z.infer<typeof generateScheduleTripsSchema>;

export interface GenerateTripsCount {
  /** Trips created, or that would be created on a dry run. */
  created: number;
  /** Trips that already existed and were skipped. */
  existing: number;
  /** New trips left without vehicle or driver (inactive, expired license or overlap). */
  unassigned: number;
}

export interface GenerateTripsResult extends GenerateTripsCount {
  from: string;
  to: string;
  dryRun: boolean;
  schedules: (GenerateTripsCount & { scheduleId: string })[];
}
