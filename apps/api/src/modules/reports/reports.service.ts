import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type DashboardReport,
  type LineOccupancyRow,
  ON_TIME_TOLERANCE_MINUTES,
  type OccupancyLinesQuery,
  type OccupancyTripsQuery,
  type Paginated,
  type PunctualityQuery,
  type PunctualityRow,
  type ReportRange,
  SALE_CHANNEL_LABELS,
  type SaleChannel,
  type SalesFigures,
  type SalesGroupBy,
  type SalesQuery,
  type SalesReport,
  type SalesRow,
  TIME_ZONE,
  type TripOccupancy,
  type TripOccupancyRow,
  type TripStatus,
  addDays,
  channelKey,
  dateInBuenosAires,
  fromCents,
  occupancyOf,
  resolveRange,
  toCents,
  zonedToUtc,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Branch a seller is limited to; a seller without one sees nothing. */
export interface BranchScope {
  id: string;
  name: string | null;
}

const NO_BRANCH = '00000000-0000-0000-0000-000000000000';

interface LoadFilter extends ReportRange {
  lineId?: string;
  /** Reports leave trips without vehicle out: there is no capacity to compare with. */
  requireVehicle: boolean;
  page?: { skip: number; take: number };
}

interface LoadRow {
  trip_id: string;
  departure_at: Date;
  status: TripStatus;
  vehicle_id: string | null;
  driver_id: string | null;
  capacity: number | null;
  line_id: string;
  line_code: string;
  line_name: string;
  route_name: string;
  segments: number;
  seat_segments: number;
  peak_on_board: number;
  tickets: number;
}

interface SalesSqlRow {
  key: string;
  label: string;
  channel: SaleChannel;
  purchases: number;
  tickets: number;
  gross: string;
  refunds: string;
}

interface SalesFilter extends ReportRange {
  groupBy: SalesGroupBy;
  lineId?: string;
  channel?: SaleChannel;
  branchId?: string;
}

interface PunctualitySqlRow {
  line_id: string;
  line_code: string;
  line_name: string;
  trips: number;
  avg_arrival: number;
  avg_stop: number;
  max_delay: number;
  on_time: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Occupancy of one loaded trip; zero without capacity. */
function loadOccupancy(r: LoadRow): { average: number; peak: number } {
  if (!r.capacity || r.segments <= 0) return { average: 0, peak: 0 };
  return {
    average: r.seat_segments / (r.capacity * r.segments),
    peak: r.peak_on_board / r.capacity,
  };
}

/** Reports (SPEC §7, RF33-RF36). Complex aggregates run as typed raw SQL. */
@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Sellers only see their branch (SPEC §4); everyone else, every branch. */
  async scopeOf(user: RequestUser): Promise<BranchScope | null> {
    if (user.role !== 'SELLER') return null;
    const seller = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { branch: { select: { id: true, name: true } } },
    });
    return seller?.branch ?? { id: NO_BRANCH, name: null };
  }

  // ─── Occupancy ──────────────────────────────────────────────────────────────

  async occupancyTrips(
    q: OccupancyTripsQuery,
    all = false,
  ): Promise<Paginated<TripOccupancyRow> & ReportRange> {
    const range = resolveRange(q);
    const filter: LoadFilter = { ...range, lineId: q.lineId, requireVehicle: true };
    const [rows, total] = await Promise.all([
      this.loads(
        all ? filter : { ...filter, page: { skip: (q.page - 1) * q.limit, take: q.limit } },
      ),
      this.countTrips(filter),
    ]);
    return {
      ...range,
      data: rows.map((r) => ({
        tripId: r.trip_id,
        lineCode: r.line_code,
        lineName: r.line_name,
        routeName: r.route_name,
        departureAt: r.departure_at.toISOString(),
        status: r.status,
        capacity: r.capacity ?? 0,
        tickets: r.tickets,
        ...loadOccupancy(r),
      })),
      meta: { page: q.page, limit: q.limit, total },
    };
  }

  /** Weighted by seat-segments, not an average of the trips' percentages. */
  async occupancyLines(
    q: OccupancyLinesQuery,
  ): Promise<ReportRange & { rows: LineOccupancyRow[] }> {
    const range = resolveRange(q);
    const rows = await this.loads({ ...range, requireVehicle: true });
    const lines = new Map<
      string,
      LineOccupancyRow & { sold: number; offered: number; peaks: number }
    >();
    for (const r of rows) {
      const line = lines.get(r.line_id) ?? {
        lineId: r.line_id,
        lineCode: r.line_code,
        lineName: r.line_name,
        trips: 0,
        tickets: 0,
        average: 0,
        peak: 0,
        sold: 0,
        offered: 0,
        peaks: 0,
      };
      line.trips++;
      line.tickets += r.tickets;
      line.sold += r.seat_segments;
      line.offered += (r.capacity ?? 0) * Math.max(r.segments, 0);
      line.peaks += loadOccupancy(r).peak;
      lines.set(r.line_id, line);
    }
    return {
      ...range,
      rows: [...lines.values()]
        .sort((a, b) => a.lineCode.localeCompare(b.lineCode, 'es', { numeric: true }))
        .map(({ sold, offered, peaks, ...line }) => ({
          ...line,
          average: offered ? sold / offered : 0,
          peak: line.trips ? peaks / line.trips : 0,
        })),
    };
  }

  /** Passengers on board in each segment of a trip (the trip detail section). */
  async tripOccupancy(tripId: string): Promise<TripOccupancy> {
    const trip = await this.prisma.trip.findUnique({
      where: { id: tripId },
      select: {
        id: true,
        vehicle: { select: { capacity: true } },
        route: {
          select: {
            stops: { orderBy: { stopOrder: 'asc' }, include: { stop: { select: { name: true } } } },
          },
        },
        tickets: { where: { status: 'CONFIRMED' }, select: { fromOrder: true, toOrder: true } },
      },
    });
    if (!trip) throw new NotFoundException('El viaje no existe.');
    const stops = trip.route.stops;
    const segments = stops.slice(0, -1).map((s, i) => ({
      fromOrder: s.stopOrder,
      toOrder: stops[i + 1]!.stopOrder,
      fromName: s.stop.name,
      toName: stops[i + 1]!.stop.name,
      onBoard: trip.tickets.filter((t) => t.fromOrder <= s.stopOrder && s.stopOrder < t.toOrder)
        .length,
    }));
    const capacity = trip.vehicle?.capacity ?? null;
    return {
      tripId: trip.id,
      capacity,
      tickets: trip.tickets.length,
      segments,
      ...occupancyOf(
        capacity ?? 0,
        segments.map((s) => s.onBoard),
      ),
    };
  }

  // ─── Sales ──────────────────────────────────────────────────────────────────

  async sales(q: SalesQuery, user: RequestUser): Promise<SalesReport> {
    const range = resolveRange(q);
    const scope = await this.scopeOf(user);
    const rows = await this.salesRows({
      ...range,
      groupBy: q.groupBy,
      lineId: q.lineId,
      channel: q.channel,
      branchId: scope?.id ?? q.branchId,
    });
    return {
      ...range,
      groupBy: q.groupBy,
      branchName: scope?.name ?? null,
      rows,
      totals: sumFigures(rows),
    };
  }

  private async salesRows(f: SalesFilter): Promise<SalesRow[]> {
    const local = Prisma.sql`(p.paid_at AT TIME ZONE ${TIME_ZONE})`;
    const [key, label] = {
      day: [
        Prisma.sql`to_char(${local}, 'YYYY-MM-DD')`,
        Prisma.sql`to_char(${local}, 'YYYY-MM-DD')`,
      ],
      line: [Prisma.sql`l.id::text`, Prisma.sql`l.code || ' ' || l.name`],
      channel: [Prisma.sql`p.channel::text`, Prisma.sql`p.channel::text`],
      branch: [Prisma.sql`coalesce(b.id::text, 'online')`, Prisma.sql`coalesce(b.name, 'Online')`],
    }[f.groupBy];
    const raw = await this.prisma.$queryRaw<SalesSqlRow[]>`
      WITH p AS (
        SELECT p.id, p.channel, p.total, p.paid_at, p.branch_id,
          (SELECT tk.trip_id FROM tickets tk WHERE tk.purchase_id = p.id LIMIT 1) AS trip_id,
          (SELECT count(*) FROM tickets tk WHERE tk.purchase_id = p.id)::int AS tickets,
          coalesce((SELECT sum(rf.amount) FROM refunds rf
                    WHERE rf.purchase_id = p.id AND rf.status = 'DONE'), 0) AS refunded
        FROM purchases p
        WHERE p.paid_at >= ${zonedToUtc(f.from, '00:00')}
          AND p.paid_at < ${zonedToUtc(addDays(f.to, 1), '00:00')}
          AND p.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
          ${f.channel ? Prisma.sql`AND p.channel = ${f.channel}::sale_channel` : Prisma.empty}
          ${f.branchId ? Prisma.sql`AND p.branch_id = ${f.branchId}::uuid` : Prisma.empty}
      )
      SELECT ${key} AS key, ${label} AS label, p.channel::text AS channel,
        count(*)::int AS purchases, sum(p.tickets)::int AS tickets,
        sum(p.total)::text AS gross, sum(p.refunded)::text AS refunds
      FROM p
      JOIN trips tr ON tr.id = p.trip_id
      JOIN routes r ON r.id = tr.route_id
      JOIN lines l ON l.id = r.line_id
      LEFT JOIN branches b ON b.id = p.branch_id
      ${f.lineId ? Prisma.sql`WHERE l.id = ${f.lineId}::uuid` : Prisma.empty}
      GROUP BY 1, 2, 3`;

    const rows = new Map<string, SalesRow>();
    if (f.groupBy === 'day') {
      for (let d = f.from; d <= f.to; d = addDays(d, 1)) rows.set(d, emptyRow(d, d));
    }
    for (const r of raw) {
      const labelText =
        f.groupBy === 'channel' ? SALE_CHANNEL_LABELS[r.key as SaleChannel] : r.label;
      const row = rows.get(r.key) ?? emptyRow(r.key, labelText);
      row.purchases += r.purchases;
      row.tickets += r.tickets;
      row.gross = fromCents(toCents(row.gross) + toCents(r.gross));
      row.refunds = fromCents(toCents(row.refunds) + toCents(r.refunds));
      row.net = fromCents(toCents(row.gross) - toCents(row.refunds));
      const ch = channelKey(r.channel);
      row[ch] = fromCents(toCents(row[ch]) + toCents(r.gross));
      rows.set(r.key, row);
    }
    const list = [...rows.values()];
    return f.groupBy === 'day'
      ? list
      : list.sort((a, b) => toCents(b.gross) - toCents(a.gross) || a.label.localeCompare(b.label));
  }

  // ─── Punctuality ────────────────────────────────────────────────────────────

  async punctuality(q: PunctualityQuery): Promise<ReportRange & { rows: PunctualityRow[] }> {
    const range = resolveRange(q);
    // The first stop has no arrival worth measuring: the trip starts by leaving it.
    const raw = await this.prisma.$queryRaw<PunctualitySqlRow[]>`
      WITH ev AS (
        SELECT tr.id AS trip_id, l.id AS line_id, l.code AS line_code, l.name AS line_name,
          rs.stop_order,
          GREATEST(0, round(extract(epoch FROM (e.actual_arrival - e.scheduled_arrival)) / 60))::int
            AS delay
        FROM trips tr
        JOIN routes r ON r.id = tr.route_id
        JOIN lines l ON l.id = r.line_id
        JOIN trip_stop_events e ON e.trip_id = tr.id
        JOIN route_stops rs ON rs.id = e.route_stop_id
        WHERE tr.status = 'FINISHED'
          AND tr.service_date BETWEEN ${range.from}::date AND ${range.to}::date
          AND e.actual_arrival IS NOT NULL
          AND rs.stop_order > 1
          ${q.lineId ? Prisma.sql`AND l.id = ${q.lineId}::uuid` : Prisma.empty}
      ),
      last AS (
        SELECT DISTINCT ON (trip_id) trip_id, line_id, delay
        FROM ev ORDER BY trip_id, stop_order DESC
      ),
      by_trip AS (
        SELECT line_id, count(*)::int AS trips, avg(delay)::float8 AS avg_arrival,
          (count(*) FILTER (WHERE delay <= ${ON_TIME_TOLERANCE_MINUTES}))::int AS on_time
        FROM last GROUP BY line_id
      ),
      by_stop AS (
        SELECT line_id, line_code, line_name, avg(delay)::float8 AS avg_stop,
          max(delay)::int AS max_delay
        FROM ev GROUP BY line_id, line_code, line_name
      )
      SELECT s.line_id, s.line_code, s.line_name, t.trips, t.avg_arrival, s.avg_stop,
        s.max_delay, t.on_time
      FROM by_stop s JOIN by_trip t USING (line_id)`;
    return {
      ...range,
      rows: raw
        .sort((a, b) => a.line_code.localeCompare(b.line_code, 'es', { numeric: true }))
        .map((r) => ({
          lineId: r.line_id,
          lineCode: r.line_code,
          lineName: r.line_name,
          trips: r.trips,
          avgArrivalDelay: round1(r.avg_arrival),
          avgStopDelay: round1(r.avg_stop),
          maxDelay: r.max_delay,
          onTimeRate: r.trips ? r.on_time / r.trips : 0,
        })),
    };
  }

  // ─── Dashboard ──────────────────────────────────────────────────────────────

  async dashboard(user: RequestUser, now = new Date()): Promise<DashboardReport> {
    const today = dateInBuenosAires(now);
    const scope = await this.scopeOf(user);
    const staff = !scope;
    const [week, departures, unassigned, openIncidents, incidents] = await Promise.all([
      this.salesRows({
        from: addDays(today, -6),
        to: today,
        groupBy: 'day',
        branchId: scope?.id,
      }),
      this.loads({ from: today, to: today, requireVehicle: false }),
      staff
        ? this.prisma.trip.count({
            where: {
              status: 'SCHEDULED',
              departureAt: { gt: now, lt: new Date(+now + 7 * 86_400_000) },
              OR: [{ vehicleId: null }, { driverId: null }],
            },
          })
        : null,
      staff ? this.prisma.incident.count({ where: { resolvedAt: null } }) : null,
      staff
        ? this.prisma.incident.findMany({
            where: { resolvedAt: null },
            orderBy: { createdAt: 'desc' },
            take: 5,
            include: {
              trip: { select: { departureAt: true, route: { select: { line: true } } } },
            },
          })
        : null,
    ]);
    const todayRow = week[week.length - 1]!;
    let sold = 0;
    let offered = 0;
    for (const d of departures) {
      if (!d.capacity) continue;
      sold += d.seat_segments;
      offered += d.capacity * Math.max(d.segments, 0);
    }
    return {
      today,
      branchName: scope?.name ?? null,
      sales: {
        total: todayRow.gross,
        online: todayRow.online,
        boxOffice: todayRow.boxOffice,
        purchases: todayRow.purchases,
        tickets: todayRow.tickets,
      },
      occupancy: offered ? sold / offered : null,
      departures: departures.map((d) => ({
        tripId: d.trip_id,
        lineCode: d.line_code,
        routeName: d.route_name,
        departureAt: d.departure_at.toISOString(),
        status: d.status,
        vehicleAssigned: d.vehicle_id !== null,
        driverAssigned: d.driver_id !== null,
        capacity: d.capacity,
        tickets: d.tickets,
        occupancy: d.capacity ? loadOccupancy(d).average : null,
      })),
      unassignedTrips: unassigned,
      openIncidents,
      incidents:
        incidents?.map((i) => ({
          id: i.id,
          type: i.type,
          description: i.description,
          tripId: i.tripId,
          lineCode: i.trip.route.line.code,
          departureAt: i.trip.departureAt.toISOString(),
          createdAt: i.createdAt.toISOString(),
        })) ?? null,
      week: week.map((d) => ({ day: d.key, online: d.online, boxOffice: d.boxOffice })),
    };
  }

  // ─── Trip loads ─────────────────────────────────────────────────────────────

  private tripWhere(f: LoadFilter): Prisma.Sql {
    return Prisma.sql`
      tr.status <> 'CANCELLED'
      AND tr.service_date BETWEEN ${f.from}::date AND ${f.to}::date
      ${f.lineId ? Prisma.sql`AND r.line_id = ${f.lineId}::uuid` : Prisma.empty}
      ${f.requireVehicle ? Prisma.sql`AND tr.vehicle_id IS NOT NULL` : Prisma.empty}`;
  }

  private async countTrips(f: LoadFilter): Promise<number> {
    const [row] = await this.prisma.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total
      FROM trips tr JOIN routes r ON r.id = tr.route_id
      WHERE ${this.tripWhere(f)}`;
    return row?.total ?? 0;
  }

  /**
   * Trips with their seat-segments sold and the most passengers on board in a segment
   * (SPEC §5.5): each confirmed ticket counts once in every segment it covers.
   */
  private loads(f: LoadFilter): Promise<LoadRow[]> {
    return this.prisma.$queryRaw<LoadRow[]>`
      WITH t AS (
        SELECT tr.id, tr.departure_at, tr.status, tr.vehicle_id, tr.driver_id, v.capacity,
          l.id AS line_id, l.code AS line_code, l.name AS line_name, r.name AS route_name,
          (SELECT count(*) FROM route_stops rs WHERE rs.route_id = tr.route_id)::int - 1
            AS segments
        FROM trips tr
        JOIN routes r ON r.id = tr.route_id
        JOIN lines l ON l.id = r.line_id
        LEFT JOIN vehicles v ON v.id = tr.vehicle_id
        WHERE ${this.tripWhere(f)}
        ORDER BY tr.departure_at, l.code, tr.id
        ${f.page ? Prisma.sql`LIMIT ${f.page.take} OFFSET ${f.page.skip}` : Prisma.empty}
      ),
      loads AS (
        SELECT tk.trip_id, k, count(*)::int AS on_board
        FROM tickets tk
        JOIN t ON t.id = tk.trip_id
        CROSS JOIN LATERAL generate_series(tk.from_order::int, tk.to_order::int - 1) AS k
        WHERE tk.status = 'CONFIRMED'
        GROUP BY tk.trip_id, k
      ),
      agg AS (
        SELECT trip_id, sum(on_board)::int AS seat_segments, max(on_board)::int AS peak_on_board
        FROM loads GROUP BY trip_id
      ),
      cnt AS (
        SELECT tk.trip_id, count(*)::int AS tickets
        FROM tickets tk JOIN t ON t.id = tk.trip_id
        WHERE tk.status = 'CONFIRMED'
        GROUP BY tk.trip_id
      )
      SELECT t.id AS trip_id, t.departure_at, t.status::text AS status, t.vehicle_id, t.driver_id,
        t.capacity, t.line_id, t.line_code, t.line_name, t.route_name, t.segments,
        coalesce(agg.seat_segments, 0) AS seat_segments,
        coalesce(agg.peak_on_board, 0) AS peak_on_board,
        coalesce(cnt.tickets, 0) AS tickets
      FROM t
      LEFT JOIN agg ON agg.trip_id = t.id
      LEFT JOIN cnt ON cnt.trip_id = t.id
      ORDER BY t.departure_at, t.line_code, t.id`;
  }
}

function emptyRow(key: string, label: string): SalesRow {
  return {
    key,
    label,
    purchases: 0,
    tickets: 0,
    gross: '0.00',
    refunds: '0.00',
    net: '0.00',
    online: '0.00',
    boxOffice: '0.00',
  };
}

function sumFigures(rows: readonly SalesFigures[]): SalesFigures {
  const sum = (k: 'gross' | 'refunds' | 'net' | 'online' | 'boxOffice') =>
    fromCents(rows.reduce((acc, r) => acc + toCents(r[k]), 0));
  return {
    purchases: rows.reduce((a, r) => a + r.purchases, 0),
    tickets: rows.reduce((a, r) => a + r.tickets, 0),
    gross: sum('gross'),
    refunds: sum('refunds'),
    net: sum('net'),
    online: sum('online'),
    boxOffice: sum('boxOffice'),
  };
}
