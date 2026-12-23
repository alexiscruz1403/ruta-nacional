import { type Prisma, type PrismaClient } from '../../../generated/prisma/client';
import { type DemoData } from './build';
import { type SalesRows } from './sales';

type Tx = Prisma.TransactionClient;

/** Rows per INSERT. */
const CHUNK = 500;

/**
 * Columns of the big tables, by field. createMany compiles a statement for each number of rows,
 * which with this many rows takes a minute and a lot of memory: these go as one JSON parameter.
 * Columns left out keep the default of the database, so every row must have the ones listed.
 */
const BULK = {
  trips: {
    id: 'id',
    routeId: 'route_id',
    scheduleId: 'schedule_id',
    vehicleId: 'vehicle_id',
    driverId: 'driver_id',
    serviceDate: 'service_date',
    departureAt: 'departure_at',
    arrivalAt: 'arrival_at',
    status: 'status',
    actualDepartureAt: 'actual_departure_at',
    actualArrivalAt: 'actual_arrival_at',
    cancelReason: 'cancel_reason',
    createdAt: 'created_at',
  },
  trip_stop_events: {
    tripId: 'trip_id',
    routeStopId: 'route_stop_id',
    scheduledArrival: 'scheduled_arrival',
    actualArrival: 'actual_arrival',
    actualDeparture: 'actual_departure',
  },
  purchases: {
    id: 'id',
    code: 'code',
    userId: 'user_id',
    sellerId: 'seller_id',
    branchId: 'branch_id',
    channel: 'channel',
    buyerEmail: 'buyer_email',
    buyerName: 'buyer_name',
    total: 'total',
    status: 'status',
    expiresAt: 'expires_at',
    paidAt: 'paid_at',
    createdAt: 'created_at',
  },
  tickets: {
    id: 'id',
    code: 'code',
    purchaseId: 'purchase_id',
    tripId: 'trip_id',
    seatNumber: 'seat_number',
    fromOrder: 'from_order',
    toOrder: 'to_order',
    originStopId: 'origin_stop_id',
    destinationStopId: 'destination_stop_id',
    passengerFirstName: 'passenger_first_name',
    passengerLastName: 'passenger_last_name',
    docType: 'doc_type',
    docNumber: 'doc_number',
    price: 'price',
    status: 'status',
    holdExpiresAt: 'hold_expires_at',
    boardingStatus: 'boarding_status',
    boardedAt: 'boarded_at',
    alightedAt: 'alighted_at',
    boardedStopOrder: 'boarded_stop_order',
    qrNonce: 'qr_nonce',
    cancelledAt: 'cancelled_at',
    refundAmount: 'refund_amount',
    createdAt: 'created_at',
  },
  payments: {
    id: 'id',
    purchaseId: 'purchase_id',
    provider: 'provider',
    providerRef: 'provider_ref',
    status: 'status',
    amount: 'amount',
    amountReceived: 'amount_received',
    raw: 'raw',
    recordedById: 'recorded_by',
    createdAt: 'created_at',
  },
  refunds: {
    purchaseId: 'purchase_id',
    paymentId: 'payment_id',
    amount: 'amount',
    reason: 'reason',
    status: 'status',
    providerRef: 'provider_ref',
    requestedById: 'requested_by',
    createdAt: 'created_at',
  },
  audit_logs: {
    userId: 'user_id',
    action: 'action',
    entity: 'entity',
    entityId: 'entity_id',
    meta: 'meta',
    createdAt: 'created_at',
  },
} as const;

async function bulkInsert<T extends keyof BulkRows>(
  tx: Tx,
  table: T,
  rows: readonly BulkRows[T][],
): Promise<void> {
  const fields = Object.entries(BULK[table]);
  const columns = fields.map(([, column]) => `"${column}"`).join(', ');
  // The names come from the constant above; the data travels as a parameter.
  const sql = `INSERT INTO "${table}" (${columns})
    SELECT ${columns} FROM json_populate_recordset(NULL::"${table}", $1::json)`;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK).map((row) => {
      const values = row as Record<string, unknown>;
      return Object.fromEntries(fields.map(([field, column]) => [column, values[field] ?? null]));
    });
    await tx.$executeRawUnsafe(sql, JSON.stringify(chunk));
  }
}

interface BulkRows {
  trips: DemoData['trips'][number];
  trip_stop_events: DemoData['tripStopEvents'][number];
  purchases: SalesRows['purchases'][number];
  tickets: SalesRows['tickets'][number];
  payments: SalesRows['payments'][number];
  refunds: SalesRows['refunds'][number];
  audit_logs: SalesRows['auditLogs'][number];
}

/** Tables the reset leaves alone: the migrations and the day of the last reset. */
export const KEPT_TABLES = ['_prisma_migrations', 'demo_state'] as const;

/** Empties every table but KEPT_TABLES. */
export async function truncateAll(tx: Tx): Promise<void> {
  const tables = await tx.$queryRaw<{ name: string }[]>`
    SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname = current_schema()
      AND tablename <> ALL (${[...KEPT_TABLES]})`;
  await tx.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => t.name).join(', ')} CASCADE`);
}

/** Vehicle photos already stored, with the vehicle each one belongs to. */
export type SeedPhoto = Prisma.StoredFileCreateManyInput & { id: string; vehicleId: string };

/** Inserts the demo in an empty database. */
export async function insertDemo(
  tx: Tx,
  data: DemoData,
  photos: readonly SeedPhoto[] = [],
): Promise<void> {
  async function insert<T>(rows: readonly T[], create: (chunk: T[]) => Promise<unknown>) {
    for (let i = 0; i < rows.length; i += CHUNK) await create(rows.slice(i, i + CHUNK));
  }
  const photoOf = new Map(photos.map((p) => [p.vehicleId, p.id]));

  await insert(data.companySettings, (d) => tx.companySettings.createMany({ data: d }));
  await insert(data.branches, (d) => tx.branch.createMany({ data: d }));
  await insert(data.users, (d) => tx.user.createMany({ data: d }));
  await insert(data.driverProfiles, (d) => tx.driverProfile.createMany({ data: d }));
  await insert(data.terminals, (d) => tx.terminal.createMany({ data: d }));
  await insert(data.stops, (d) => tx.stop.createMany({ data: d }));
  await insert(data.seatLayouts, (d) => tx.seatLayout.createMany({ data: d }));
  await insert(data.seatLayoutDecks, (d) => tx.seatLayoutDeck.createMany({ data: d }));
  await insert(data.layoutSeats, (d) => tx.layoutSeat.createMany({ data: d }));
  await insert(
    photos.map(({ vehicleId: _vehicleId, ...file }) => file),
    (d) => tx.storedFile.createMany({ data: d }),
  );
  await insert(
    data.vehicles.map((v) => ({ ...v, photoFileId: photoOf.get(v.id) ?? null })),
    (d) => tx.vehicle.createMany({ data: d }),
  );
  await insert(data.lines, (d) => tx.line.createMany({ data: d }));
  await insert(data.routes, (d) => tx.route.createMany({ data: d }));
  await insert(data.routeStops, (d) => tx.routeStop.createMany({ data: d }));
  await insert(data.routeLegs, (d) => tx.routeLeg.createMany({ data: d }));
  await insert(data.schedules, (d) => tx.schedule.createMany({ data: d }));
  await bulkInsert(tx, 'trips', data.trips);
  await bulkInsert(tx, 'trip_stop_events', data.tripStopEvents);
  await insert(data.incidents, (d) => tx.incident.createMany({ data: d }));
  await bulkInsert(tx, 'audit_logs', data.auditLogs);
  for (const rows of data.sales) {
    await bulkInsert(tx, 'purchases', rows.purchases);
    await bulkInsert(tx, 'tickets', rows.tickets);
    await bulkInsert(tx, 'payments', rows.payments);
    await bulkInsert(tx, 'refunds', rows.refunds);
    await bulkInsert(tx, 'audit_logs', rows.auditLogs);
  }
}

/** The seed runs whole or not at all. It takes seconds; the limit covers a busy server. */
export const SEED_TRANSACTION = { maxWait: 30_000, timeout: 300_000 } as const;

export async function writeDemo(
  prisma: Pick<PrismaClient, '$transaction'>,
  data: DemoData,
  photos: readonly SeedPhoto[] = [],
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await truncateAll(tx);
    await insertDemo(tx, data, photos);
  }, SEED_TRANSACTION);
}
