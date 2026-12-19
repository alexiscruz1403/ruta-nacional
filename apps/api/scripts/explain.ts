/**
 * EXPLAIN (ANALYZE, BUFFERS) of the hot queries (SPEC Etapa 9) over the seeded database.
 * The SQL is the one the services run (raw SQL as written, Prisma queries as they translate),
 * with real ids from the data.
 *
 *   pnpm --filter @boleteria/api explain            # summary
 *   pnpm --filter @boleteria/api explain --plans    # plus each plan as text
 *
 * Read only: every query runs inside a transaction that is rolled back. Each one runs once
 * before it is measured, so the times are warm.
 */
import 'dotenv/config';
import { Client } from 'pg';

interface PlanNode {
  'Node Type': string;
  'Relation Name'?: string;
  'Index Name'?: string;
  'Actual Rows'?: number;
  'Actual Loops'?: number;
  'Rows Removed by Filter'?: number;
  Plans?: PlanNode[];
}

interface Explained {
  Plan: PlanNode;
  'Planning Time': number;
  'Execution Time': number;
}

const showPlans = process.argv.includes('--plans');
const db = new Client({ connectionString: process.env.DATABASE_URL });

/** Tables that grow with every sale or trip: a sequential scan there does not scale. */
const GROWING = new Set([
  'trips',
  'tickets',
  'purchases',
  'payments',
  'refunds',
  'audit_logs',
  'trip_stop_events',
  'ticket_scans',
  'incidents',
]);

function scans(node: PlanNode, out: string[] = []): string[] {
  if (node['Relation Name']) {
    const how = node['Index Name']
      ? `${node['Node Type']} ${node['Index Name']}`
      : node['Node Type'];
    const flag =
      node['Node Type'] === 'Seq Scan' && GROWING.has(node['Relation Name']) ? ' (!)' : '';
    out.push(`${node['Relation Name']}: ${how}${flag}`);
  }
  // A bitmap scan names its index in the child node, which has no relation.
  if (node['Node Type'] === 'Bitmap Index Scan' && out.length) {
    out[out.length - 1] += ` ${node['Index Name']}`;
  }
  for (const child of node.Plans ?? []) scans(child, out);
  return out;
}

/** Rows read by the scans (before filters drop them): what grows with the data. */
function scanned(node: PlanNode): number {
  const own = node['Relation Name']
    ? (node['Actual Rows'] ?? 0) + (node['Rows Removed by Filter'] ?? 0)
    : 0;
  return own + (node.Plans ?? []).reduce((sum, child) => sum + scanned(child), 0);
}

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query(sql, params);
  if (!rows[0]) throw new Error(`No data for: ${sql}`);
  return rows[0] as T;
}

async function main() {
  await db.connect();
  await db.query('ANALYZE');

  // Real values from the seed.
  const { origin } = await one<{ origin: string }>(
    `SELECT s.id AS origin FROM stops s JOIN terminals t ON t.id = s.terminal_id
     WHERE s.name ILIKE '%Retiro%' LIMIT 1`,
  );
  const { destination } = await one<{ destination: string }>(
    `SELECT s.id AS destination FROM stops s JOIN terminals t ON t.id = s.terminal_id
     WHERE s.name ILIKE '%Córdoba%' LIMIT 1`,
  );
  const busy = await one<{ trip_id: string; driver_id: string; service_date: string }>(
    `SELECT t.id AS trip_id, t.driver_id, t.service_date::text AS service_date
     FROM trips t JOIN tickets tk ON tk.trip_id = t.id
     WHERE t.driver_id IS NOT NULL AND t.status = 'SCHEDULED'
     GROUP BY t.id ORDER BY count(*) DESC LIMIT 1`,
  );
  const { user_id } = await one<{ user_id: string }>(
    `SELECT user_id FROM purchases WHERE user_id IS NOT NULL
     GROUP BY user_id ORDER BY count(*) DESC LIMIT 1`,
  );

  const queries: { name: string; sql: string; params?: unknown[] }[] = [
    {
      name: 'Search (SearchService.trips)',
      params: [origin, destination, busy.service_date],
      sql: `WITH segs AS (
          SELECT t.id AS trip_id, v.layout_id, o.stop_order::int AS from_order,
            d.stop_order::int AS to_order,
            t.departure_at + make_interval(mins => o.minutes_from_start + o.dwell_minutes) AS seg_departure
          FROM route_stops o
          JOIN route_stops d ON d.route_id = o.route_id AND d.stop_order > o.stop_order
          JOIN routes r ON r.id = o.route_id AND r.active
          JOIN lines l ON l.id = r.line_id AND l.active
          JOIN trips t ON t.route_id = r.id AND t.status = 'SCHEDULED' AND t.vehicle_id IS NOT NULL
          JOIN vehicles v ON v.id = t.vehicle_id
          WHERE o.stop_id = $1::uuid AND d.stop_id = $2::uuid
            AND o.boarding_allowed AND d.alighting_allowed
            AND t.service_date BETWEEN $3::date - 1 AND $3::date + 1)
        SELECT s.*,
          ((SELECT count(*) FROM layout_seats ls WHERE ls.layout_id = s.layout_id)
            - (SELECT count(DISTINCT tk.seat_number) FROM tickets tk
               WHERE tk.trip_id = s.trip_id
                 AND tk.segment && int4range(s.from_order, s.to_order, '[)')
                 AND (tk.status = 'CONFIRMED' OR (tk.status = 'HELD' AND tk.hold_expires_at > now()))))::int
        FROM segs s ORDER BY s.seg_departure`,
    },
    {
      name: 'Seat map (takenSeats)',
      params: [busy.trip_id],
      sql: `SELECT seat_number, bool_or(status = 'CONFIRMED') AS sold FROM tickets
        WHERE trip_id = $1::uuid AND segment && int4range(1, 3, '[)')
          AND (status = 'CONFIRMED' OR (status = 'HELD' AND hold_expires_at > now()))
        GROUP BY seat_number`,
    },
    {
      name: 'Expired holds (job)',
      sql: `SELECT id FROM tickets WHERE status = 'HELD' AND hold_expires_at < now()`,
    },
    {
      name: 'Back office purchases, first page',
      sql: `SELECT p.* FROM purchases p
        WHERE EXISTS (SELECT 1 FROM tickets t WHERE t.purchase_id = p.id)
        ORDER BY p.created_at DESC LIMIT 20`,
    },
    {
      name: 'Back office purchases, total',
      sql: `SELECT count(*) FROM purchases p
        WHERE EXISTS (SELECT 1 FROM tickets t WHERE t.purchase_id = p.id)`,
    },
    {
      name: 'Back office purchases, one day',
      params: [busy.service_date],
      sql: `SELECT p.* FROM purchases p
        WHERE p.created_at >= $1::date - 7 AND p.created_at < $1::date - 6
          AND EXISTS (SELECT 1 FROM tickets t WHERE t.purchase_id = p.id)
        ORDER BY p.created_at DESC LIMIT 20`,
    },
    {
      name: 'Mis compras',
      params: [user_id],
      sql: `SELECT * FROM purchases WHERE user_id = $1::uuid AND status <> 'PENDING_PAYMENT'
        ORDER BY created_at DESC LIMIT 20`,
    },
    {
      name: 'Back office trips, one day',
      params: [busy.service_date],
      sql: `SELECT * FROM trips WHERE service_date >= $1::date AND service_date <= $1::date
        ORDER BY departure_at, id LIMIT 50`,
    },
    {
      name: 'Driver trips',
      params: [busy.driver_id, busy.service_date],
      sql: `SELECT * FROM trips WHERE driver_id = $1::uuid
        AND service_date BETWEEN $2::date AND $2::date + 7 ORDER BY departure_at`,
    },
    {
      name: 'Trip passengers',
      params: [busy.trip_id],
      sql: `SELECT * FROM tickets WHERE trip_id = $1::uuid AND status = 'CONFIRMED'
        ORDER BY seat_number`,
    },
    {
      name: 'Sales report (30 days)',
      params: [busy.service_date],
      sql: `SELECT p.id, p.channel, p.total FROM purchases p
        WHERE p.paid_at >= $1::date - 30 AND p.paid_at < $1::date + 1
          AND p.status IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
    },
    {
      name: 'Occupancy report (30 days)',
      params: [busy.service_date],
      sql: `WITH t AS (
          SELECT tr.id FROM trips tr JOIN routes r ON r.id = tr.route_id
          WHERE tr.status <> 'CANCELLED'
            AND tr.service_date BETWEEN $1::date - 30 AND $1::date)
        SELECT tk.trip_id, count(*) FROM tickets tk JOIN t ON t.id = tk.trip_id
        WHERE tk.status = 'CONFIRMED' GROUP BY tk.trip_id`,
    },
    {
      name: 'Audit log, first page',
      sql: `SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 20`,
    },
    {
      name: 'Open incidents',
      sql: `SELECT * FROM incidents WHERE resolved_at IS NULL ORDER BY created_at DESC LIMIT 20`,
    },
  ];

  const rows: { query: string; ms: string; rows: number; scans: string }[] = [];
  for (const q of queries) {
    await db.query('BEGIN');
    try {
      // Warm-up run: the first one pays for the catalog and plan caches, not the query.
      await db.query(q.sql, q.params ?? []);
      const { rows: out } = await db.query(
        `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.sql}`,
        q.params ?? [],
      );
      const [plan] = out[0]['QUERY PLAN'] as Explained[];
      rows.push({
        query: q.name,
        ms: (plan!['Planning Time'] + plan!['Execution Time']).toFixed(2),
        rows: scanned(plan!.Plan),
        scans: [...new Set(scans(plan!.Plan))].join('; '),
      });
      if (showPlans) {
        const { rows: text } = await db.query(
          `EXPLAIN (ANALYZE, BUFFERS) ${q.sql}`,
          q.params ?? [],
        );
        console.log(`\n== ${q.name}\n${text.map((r) => r['QUERY PLAN']).join('\n')}`);
      }
    } finally {
      await db.query('ROLLBACK');
    }
  }

  const sizes = await db.query(
    `SELECT relname, n_live_tup FROM pg_stat_user_tables
     WHERE relname = ANY($1) ORDER BY relname`,
    [[...GROWING]],
  );
  console.log('\nRows:', sizes.rows.map((r) => `${r.relname} ${r.n_live_tup}`).join(', '));
  console.log('(!) = sequential scan on a table that grows with sales or trips\n');
  for (const r of rows)
    console.log(
      `${r.ms.padStart(7)} ms ${String(r.rows).padStart(6)} rows  ${r.query}\n${' '.repeat(23)}${r.scans}`,
    );
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void db.end());
