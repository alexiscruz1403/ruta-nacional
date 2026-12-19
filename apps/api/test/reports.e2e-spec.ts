import {
  type DashboardReport,
  type LineOccupancyRow,
  type Paginated,
  type PunctualityRow,
  type SalesReport,
  type TripOccupancy,
  type TripOccupancyRow,
  dateInBuenosAires,
  zonedToUtc,
} from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type TestContext,
  createUser,
  createTestApp,
  login,
  loginAs,
  resetDatabase,
} from './fixtures';

const API = '/api/v1';
const MINUTE = 60_000;
const STOPS = [
  { city: 'Retiro', minutes: 0 },
  { city: 'Rosario', minutes: 240 },
  { city: 'Córdoba', minutes: 600 },
];
/** A finished trip in the past, away from today so the dashboard does not see it. */
const DAY = '2026-12-04';
const RANGE = 'from=2026-12-01&to=2026-12-10';

type Auth = { Authorization: string };

describe('Reports (e2e)', () => {
  let ctx: TestContext;
  let admin: Auth;
  let seller: Auth;
  let finishedTripId: string;
  let todayTripId: string;
  let branchA: string;
  let seq = 0;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    const stops = await Promise.all(
      STOPS.map((s) => p.stop.create({ data: { name: s.city, city: s.city, province: 'X' } })),
    );
    const line = await p.line.create({ data: { code: 'L1', name: 'Buenos Aires - Córdoba' } });
    const route = await p.route.create({
      data: { lineId: line.id, name: 'Retiro a Córdoba', direction: 'OUTBOUND' },
    });
    await p.routeStop.createMany({
      data: STOPS.map((s, i) => ({
        routeId: route.id,
        stopId: stops[i]!.id,
        stopOrder: i + 1,
        minutesFromStart: s.minutes,
        fareFromStart: i * 1000,
      })),
    });
    const routeStops = await p.routeStop.findMany({
      where: { routeId: route.id },
      orderBy: { stopOrder: 'asc' },
    });
    const layout = await p.seatLayout.create({
      data: {
        name: 'Chico',
        decks: { create: { deck: 1, rows: 2, cols: 2 } },
        seats: {
          create: [1, 2, 3, 4].map((n) => ({
            seatNumber: n,
            deck: 1,
            row: Math.ceil(n / 2),
            col: ((n - 1) % 2) + 1,
            seatType: 'SEMI_CAMA' as const,
          })),
        },
      },
    });
    const vehicle = await p.vehicle.create({
      data: {
        plate: 'AB123CD',
        brand: 'M',
        model: 'G8',
        year: 2022,
        layoutId: layout.id,
        capacity: 4,
      },
    });
    const driver = await createUser(p, 'DRIVER');

    // Finished trip: 7 minutes late at Rosario, 3 at Córdoba.
    const departureAt = zonedToUtc(DAY, '08:00');
    const finished = await p.trip.create({
      data: {
        routeId: route.id,
        vehicleId: vehicle.id,
        driverId: driver.id,
        serviceDate: new Date(`${DAY}T00:00:00Z`),
        departureAt,
        arrivalAt: new Date(+departureAt + 600 * MINUTE),
        status: 'FINISHED',
        actualDepartureAt: departureAt,
        actualArrivalAt: new Date(+departureAt + 603 * MINUTE),
      },
    });
    finishedTripId = finished.id;
    await p.tripStopEvent.createMany({
      data: routeStops.map((rs, i) => {
        const scheduledArrival = new Date(+departureAt + rs.minutesFromStart * MINUTE);
        return {
          tripId: finished.id,
          routeStopId: rs.id,
          scheduledArrival,
          actualArrival: new Date(+scheduledArrival + [0, 7, 3][i]! * MINUTE),
        };
      }),
    });

    // A trip in a few minutes, with vehicle and without driver.
    const todayAt = new Date(Date.now() + 5 * MINUTE);
    todayTripId = (
      await p.trip.create({
        data: {
          routeId: route.id,
          vehicleId: vehicle.id,
          serviceDate: new Date(`${dateInBuenosAires(todayAt)}T00:00:00Z`),
          departureAt: todayAt,
          arrivalAt: new Date(+todayAt + 600 * MINUTE),
        },
      })
    ).id;

    const a = await p.branch.create({ data: { name: 'Sucursal A', city: 'X', address: 'Y' } });
    const b = await p.branch.create({ data: { name: 'Sucursal B', city: 'X', address: 'Y' } });
    branchA = a.id;
    const sellerUser = await createUser(p, 'SELLER', { branchId: a.id });
    seller = (await login(ctx, sellerUser.email)).auth;
    admin = (await loginAs(ctx, 'ADMIN')).auth;

    const ticket = (
      tripId: string,
      seatNumber: number,
      from: number,
      to: number,
      status: 'CONFIRMED' | 'CANCELLED' = 'CONFIRMED',
    ) => ({
      code: `TK-R${String(++seq).padStart(5, '0')}`,
      tripId,
      seatNumber,
      fromOrder: from,
      toOrder: to,
      originStopId: stops[from - 1]!.id,
      destinationStopId: stops[to - 1]!.id,
      price: (to - from) * 1000,
      status,
    });
    const purchase = async (
      code: string,
      data: {
        channel?: 'ONLINE' | 'BOX_OFFICE';
        branchId?: string;
        total: number;
        status?: 'PAID' | 'REFUNDED' | 'PENDING_PAYMENT';
        paidAt: Date | null;
        refund?: number;
        tickets: ReturnType<typeof ticket>[];
      },
    ) => {
      const row = await p.purchase.create({
        data: {
          code,
          channel: data.channel ?? 'ONLINE',
          branchId: data.branchId,
          buyerEmail: 'ana@test.com',
          total: data.total,
          status: data.status ?? 'PAID',
          expiresAt: new Date(),
          paidAt: data.paidAt,
          createdAt: data.paidAt ?? new Date(),
          tickets: { create: data.tickets },
        },
      });
      if (!data.paidAt) return;
      const payment = await p.payment.create({
        data: {
          purchaseId: row.id,
          provider: data.channel === 'BOX_OFFICE' ? 'CASH' : 'MERCADO_PAGO',
          providerRef: `REF-${code}`,
          status: 'APPROVED',
          amount: data.total,
        },
      });
      if (data.refund) {
        await p.refund.create({
          data: {
            purchaseId: row.id,
            paymentId: payment.id,
            amount: data.refund,
            reason: 'Prueba',
            status: 'DONE',
          },
        });
      }
    };

    // On board: Retiro → Rosario 3 (seats 1, 2, 4), Rosario → Córdoba 2 (seats 1, 3).
    await purchase('BL-ONLINE', {
      total: 3000,
      paidAt: zonedToUtc('2026-12-02', '10:00'),
      refund: 500,
      tickets: [ticket(finished.id, 1, 1, 3), ticket(finished.id, 3, 2, 3)],
    });
    await purchase('BL-BRANCHA', {
      channel: 'BOX_OFFICE',
      branchId: a.id,
      total: 2000,
      paidAt: zonedToUtc('2026-12-03', '09:00'),
      tickets: [ticket(finished.id, 2, 1, 2), ticket(finished.id, 4, 1, 2)],
    });
    await purchase('BL-BRANCHB', {
      channel: 'BOX_OFFICE',
      branchId: b.id,
      total: 1000,
      status: 'REFUNDED',
      paidAt: zonedToUtc('2026-12-03', '23:30'),
      refund: 1000,
      tickets: [ticket(finished.id, 2, 2, 3, 'CANCELLED')],
    });
    // Never paid, and paid out of the range: neither counts.
    await purchase('BL-PENDING', {
      total: 1000,
      status: 'PENDING_PAYMENT',
      paidAt: null,
      tickets: [ticket(todayTripId, 2, 1, 2, 'CANCELLED')],
    });
    await purchase('BL-LATER', {
      total: 2000,
      paidAt: zonedToUtc('2026-12-11', '00:30'),
      tickets: [ticket(finished.id, 4, 2, 3)],
    });
    // Sold today, online: what the dashboard shows.
    await purchase('BL-TODAY', {
      total: 2000,
      paidAt: new Date(Date.now() - MINUTE),
      tickets: [ticket(todayTripId, 1, 1, 3)],
    });
    await p.incident.create({
      data: {
        tripId: finished.id,
        reportedById: driver.id,
        type: 'DELAY',
        description: 'Tránsito lento',
        delayMinutes: 7,
      },
    });
  });

  const get = (path: string, auth: Auth = admin) => ctx.http.get(`${API}${path}`).set(auth);

  it('measures occupancy by segment, by trip and by line', async () => {
    // BL-LATER adds seat 4 on Rosario → Córdoba: 3 on board in each segment.
    const trip = (await get(`/trips/${finishedTripId}/occupancy`, seller).expect(200))
      .body as TripOccupancy;
    expect(trip.capacity).toBe(4);
    expect(trip.tickets).toBe(5);
    expect(trip.segments.map((s) => [s.fromName, s.toName, s.onBoard])).toEqual([
      ['Retiro', 'Rosario', 3],
      ['Rosario', 'Córdoba', 3],
    ]);
    expect(trip.average).toBeCloseTo(0.75);
    expect(trip.peak).toBeCloseTo(0.75);

    const trips = (await get(`/reports/occupancy/trips?${RANGE}`).expect(200))
      .body as Paginated<TripOccupancyRow>;
    expect(trips.meta.total).toBe(1);
    expect(trips.data[0]).toMatchObject({ tripId: finishedTripId, capacity: 4, tickets: 5 });
    expect(trips.data[0]!.average).toBeCloseTo(0.75);

    const lines = (await get(`/reports/occupancy/lines?${RANGE}`).expect(200)).body as {
      rows: LineOccupancyRow[];
    };
    expect(lines.rows).toHaveLength(1);
    expect(lines.rows[0]).toMatchObject({ lineCode: 'L1', trips: 1, tickets: 5 });
    expect(lines.rows[0]!.average).toBeCloseTo(0.75);
  });

  it('adds up sales by channel and by day, net of refunds', async () => {
    const byChannel = (await get(`/reports/sales?${RANGE}&groupBy=channel`).expect(200))
      .body as SalesReport;
    expect(byChannel.rows.map((r) => [r.label, r.purchases, r.tickets, r.gross, r.net])).toEqual([
      ['Online', 1, 2, '3000.00', '2500.00'],
      ['Ventanilla', 2, 3, '3000.00', '2000.00'],
    ]);
    expect(byChannel.totals).toMatchObject({
      purchases: 3,
      gross: '6000.00',
      refunds: '1500.00',
      net: '4500.00',
      online: '3000.00',
      boxOffice: '3000.00',
    });

    // Days in Buenos Aires: the 23:30 sale stays on the 3rd; empty days are listed too.
    const byDay = (await get('/reports/sales?from=2026-12-02&to=2026-12-04').expect(200))
      .body as SalesReport;
    expect(byDay.rows.map((r) => [r.key, r.gross])).toEqual([
      ['2026-12-02', '3000.00'],
      ['2026-12-03', '3000.00'],
      ['2026-12-04', '0.00'],
    ]);
  });

  it('limits a seller to the sales of their branch', async () => {
    const report = (await get(`/reports/sales?${RANGE}&groupBy=branch`, seller).expect(200))
      .body as SalesReport;
    expect(report.branchName).toBe('Sucursal A');
    expect(report.rows.map((r) => r.key)).toEqual([branchA]);
    expect(report.totals.gross).toBe('2000.00');

    await get(`/reports/occupancy/lines?${RANGE}`, seller).expect(403);
    await get(`/reports/punctuality?${RANGE}`, seller).expect(403);
    await get(`/reports/sales/export.csv?${RANGE}`, seller).expect(403);
  });

  it('averages the delays of finished trips', async () => {
    const res = (await get(`/reports/punctuality?${RANGE}`).expect(200)).body as {
      rows: PunctualityRow[];
    };
    expect(res.rows).toEqual([
      expect.objectContaining({
        lineCode: 'L1',
        trips: 1,
        avgArrivalDelay: 3,
        avgStopDelay: 5,
        maxDelay: 7,
        onTimeRate: 1,
      }),
    ]);
  });

  it('shows the figures of the day, and only the sales of the branch to a seller', async () => {
    const board = (await get('/reports/dashboard').expect(200)).body as DashboardReport;
    expect(board.sales).toMatchObject({ total: '2000.00', online: '2000.00', purchases: 1 });
    expect(board.departures).toEqual([
      expect.objectContaining({ tripId: todayTripId, driverAssigned: false, tickets: 1 }),
    ]);
    expect(board.occupancy).toBeCloseTo(0.25);
    expect(board.unassignedTrips).toBe(1);
    expect(board.openIncidents).toBe(1);
    expect(board.week).toHaveLength(7);
    expect(board.week.at(-1)!.online).toBe('2000.00');

    const own = (await get('/reports/dashboard', seller).expect(200)).body as DashboardReport;
    expect(own.branchName).toBe('Sucursal A');
    expect(own.sales.total).toBe('0.00');
    expect(own.incidents).toBeNull();
    expect(own.unassignedTrips).toBeNull();

    const driver = await loginAs(ctx, 'DRIVER');
    await get('/reports/dashboard', driver.auth).expect(403);
  });

  it('rejects reversed or too long ranges', async () => {
    const res = await get('/reports/sales?from=2026-12-10&to=2026-12-01').expect(400);
    expect(res.body.details[0].path).toEqual(['to']);
    await get('/reports/punctuality?from=2025-01-01&to=2026-12-01').expect(400);
  });

  it('exports CSVs for Excel, sent as they are without R2', async () => {
    const res = await get(`/reports/sales/export.csv?${RANGE}&groupBy=channel`).expect(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="ventas-.+\.csv"/);
    const text = res.text;
    expect(text.startsWith('\uFEFFCanal;Compras;Boletos;Online;Ventanilla;Bruto')).toBe(true);
    expect(text).toContain('Online;1;2;3000,00;0,00;3000,00;500,00;2500,00');
    expect(text).toContain('Total;3;5;');

    const trips = await get(`/reports/occupancy/trips/export.csv?${RANGE}`).expect(200);
    expect(trips.text).toContain(';L1;Retiro a Córdoba;Finalizado;4;5;75;75');
  });

  it('exports the purchases with the list filters, the seller only their branch', async () => {
    const all = await get('/purchases/export.csv?from=2026-12-01&to=2026-12-03').expect(200);
    for (const code of ['BL-ONLINE', 'BL-BRANCHA', 'BL-BRANCHB']) expect(all.text).toContain(code);

    const own = await get('/purchases/export.csv', seller).expect(200);
    expect(own.text).toContain('BL-BRANCHA');
    expect(own.text).not.toContain('BL-BRANCHB');
    expect(own.text).not.toContain('BL-ONLINE');
  });
});
