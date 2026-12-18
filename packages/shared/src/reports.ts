import { z } from 'zod';
import { type SaleChannel, saleChannelSchema } from './booking';
import { uuidSchema } from './common';
import { type IncidentType } from './trip-control';
import { type TripStatus } from './trips';
import { addDays, dateInBuenosAires, dateSchema, daysBetween } from './time';

// ─── Ranges ───────────────────────────────────────────────────────────────────

/** Longest range a report accepts, in days (both ends inclusive). */
export const REPORT_MAX_DAYS = 366;
/** Range used when the query leaves `from` or `to` out. */
export const REPORT_DEFAULT_DAYS = 30;
/** A trip arriving up to this many minutes late is on time (RF36). */
export const ON_TIME_TOLERANCE_MINUTES = 5;
/** Rows a CSV export may hold. */
export const CSV_MAX_ROWS = 50_000;

export interface ReportRange {
  from: string;
  to: string;
}

/** Fills the missing ends: the last 30 days up to today (Buenos Aires). */
export function resolveRange(
  q: { from?: string; to?: string },
  today: string = dateInBuenosAires(),
): ReportRange {
  const to = q.to ?? (q.from ? addDays(q.from, REPORT_DEFAULT_DAYS - 1) : today);
  const from = q.from ?? addDays(to, -(REPORT_DEFAULT_DAYS - 1));
  return { from, to };
}

const rangeShape = {
  /** Days in Buenos Aires, both inclusive. */
  from: dateSchema('la fecha desde').optional(),
  to: dateSchema('la fecha hasta').optional(),
};

function checkRange(q: { from?: string; to?: string }, ctx: z.RefinementCtx): void {
  if (!q.from || !q.to) return;
  const days = daysBetween(q.from, q.to);
  if (days < 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: 'La fecha hasta es anterior a la desde.',
    });
  } else if (days + 1 > REPORT_MAX_DAYS) {
    ctx.addIssue({
      code: 'custom',
      path: ['to'],
      message: `Elegí un rango de hasta ${REPORT_MAX_DAYS} días.`,
    });
  }
}

/** GET /reports/occupancy/lines. */
export const occupancyLinesQuerySchema = z.object(rangeShape).superRefine(checkRange);
export type OccupancyLinesQuery = z.infer<typeof occupancyLinesQuerySchema>;

/** GET /reports/occupancy/trips (and its CSV, which ignores the page). */
export const occupancyTripsQuerySchema = z
  .object({
    ...rangeShape,
    lineId: uuidSchema.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .superRefine(checkRange);
export type OccupancyTripsQuery = z.infer<typeof occupancyTripsQuerySchema>;

export const SALES_GROUP_BY = ['day', 'line', 'channel', 'branch'] as const;
export type SalesGroupBy = (typeof SALES_GROUP_BY)[number];
export const SALES_GROUP_BY_LABELS: Record<SalesGroupBy, string> = {
  day: 'Día',
  line: 'Línea',
  channel: 'Canal',
  branch: 'Sucursal',
};

/** GET /reports/sales. */
export const salesQuerySchema = z
  .object({
    ...rangeShape,
    groupBy: z.enum(SALES_GROUP_BY, { error: 'Agrupamiento inválido.' }).default('day'),
    lineId: uuidSchema.optional(),
    channel: saleChannelSchema.optional(),
    branchId: uuidSchema.optional(),
  })
  .superRefine(checkRange);
export type SalesQuery = z.infer<typeof salesQuerySchema>;

/** GET /reports/punctuality. */
export const punctualityQuerySchema = z
  .object({ ...rangeShape, lineId: uuidSchema.optional() })
  .superRefine(checkRange);
export type PunctualityQuery = z.infer<typeof punctualityQuerySchema>;

// ─── Occupancy (SPEC §5.5) ────────────────────────────────────────────────────

export interface Occupancy {
  /** Seat-segments sold over capacity × segments, 0..1. */
  average: number;
  /** Most passengers on board in any segment over capacity, 0..1. */
  peak: number;
}

/** Occupancy of a trip from the passengers on board in each segment. */
export function occupancyOf(capacity: number, onBoard: readonly number[]): Occupancy {
  if (capacity <= 0 || onBoard.length === 0) return { average: 0, peak: 0 };
  const sum = onBoard.reduce((a, b) => a + b, 0);
  return {
    average: sum / (capacity * onBoard.length),
    peak: Math.max(...onBoard) / capacity,
  };
}

/** 0.456 → 46 (whole percent, for meters and labels). */
export const toPercent = (ratio: number): number => Math.round(ratio * 100);

export interface SegmentLoad {
  fromOrder: number;
  toOrder: number;
  fromName: string;
  toName: string;
  onBoard: number;
}

/** GET /trips/:id/occupancy. */
export interface TripOccupancy extends Occupancy {
  tripId: string;
  /** Null while the trip has no vehicle. */
  capacity: number | null;
  /** Confirmed tickets. */
  tickets: number;
  segments: SegmentLoad[];
}

export interface TripOccupancyRow extends Occupancy {
  tripId: string;
  lineCode: string;
  lineName: string;
  routeName: string;
  departureAt: string;
  status: TripStatus;
  capacity: number;
  tickets: number;
}

export interface LineOccupancyRow extends Occupancy {
  lineId: string;
  lineCode: string;
  lineName: string;
  trips: number;
  tickets: number;
}

// ─── Sales (RF35) ─────────────────────────────────────────────────────────────

export interface SalesFigures {
  purchases: number;
  tickets: number;
  /** Paid amounts (ARS, 2 decimals). */
  gross: string;
  /** Refunds done on those purchases. */
  refunds: string;
  net: string;
  /** Gross split by channel, for the stacked bars. */
  online: string;
  boxOffice: string;
}

export interface SalesRow extends SalesFigures {
  /** Day (YYYY-MM-DD), line id, channel or branch id (`online` for sales without branch). */
  key: string;
  label: string;
}

export interface SalesReport extends ReportRange {
  groupBy: SalesGroupBy;
  /** Set when the API limited the report to the seller's branch. */
  branchName: string | null;
  rows: SalesRow[];
  totals: SalesFigures;
}

// ─── Punctuality (RF36) ───────────────────────────────────────────────────────

export interface PunctualityRow {
  lineId: string;
  lineCode: string;
  lineName: string;
  /** Finished trips with a recorded arrival. */
  trips: number;
  /** Average delay at the last stop reached, in minutes (early counts as 0). */
  avgArrivalDelay: number;
  /** Average delay over every stop reached after the first. */
  avgStopDelay: number;
  maxDelay: number;
  /** Trips that arrived within ON_TIME_TOLERANCE_MINUTES, 0..1. */
  onTimeRate: number;
}

export const isOnTime = (delay: number): boolean => delay <= ON_TIME_TOLERANCE_MINUTES;

// ─── Dashboard ────────────────────────────────────────────────────────────────

export interface DashboardDeparture {
  tripId: string;
  lineCode: string;
  routeName: string;
  departureAt: string;
  status: TripStatus;
  vehicleAssigned: boolean;
  driverAssigned: boolean;
  capacity: number | null;
  tickets: number;
  /** Null without vehicle. */
  occupancy: number | null;
}

export interface DashboardIncident {
  id: string;
  type: IncidentType;
  description: string;
  tripId: string;
  lineCode: string;
  departureAt: string;
  createdAt: string;
}

export interface DashboardDay {
  day: string;
  online: string;
  boxOffice: string;
}

/** GET /reports/dashboard. Fields that are null are hidden for the seller. */
export interface DashboardReport {
  today: string;
  /** The seller's branch: sales figures only count it. */
  branchName: string | null;
  sales: { total: string; online: string; boxOffice: string; purchases: number; tickets: number };
  /** Weighted occupancy of today's departures with vehicle; null when there are none. */
  occupancy: number | null;
  departures: DashboardDeparture[];
  /** Trips in the next 7 days missing a vehicle or a driver. */
  unassignedTrips: number | null;
  openIncidents: number | null;
  incidents: DashboardIncident[] | null;
  /** Gross sales of the last 7 days (oldest first) by channel. */
  week: DashboardDay[];
}

export const channelKey = (channel: SaleChannel): 'online' | 'boxOffice' =>
  channel === 'ONLINE' ? 'online' : 'boxOffice';
