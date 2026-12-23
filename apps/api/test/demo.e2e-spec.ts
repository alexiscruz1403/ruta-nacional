import { DEMO_PASSWORD, DEMO_USERS, type Role, dateInBuenosAires } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionActivityService } from '../src/modules/auth/session-activity.service';
import { TripGenerationJob } from '../src/modules/schedules/trip-generation.job';
import { DemoResetService } from '../src/modules/demo/reset/demo-reset.service';
import { ResetGate } from '../src/modules/demo/reset/reset-gate';
import { SalesSimulator } from '../src/modules/demo/simulation/sales.simulator';
import { SimulationService } from '../src/modules/demo/simulation/simulation.service';
import { planPassenger, planResolution, planTrip } from '../src/modules/demo/trip-plan';
import { RefundsService } from '../src/modules/payments/refunds.service';
import { StorageService } from '../src/modules/storage/storage.service';
import { type TestContext, cookiePair, createTestApp, createUser, login } from './fixtures';

const API = '/api/v1';
const demoUser = (role: Role) => DEMO_USERS.find((u) => u.role === role)!;
const MINUTE = 60_000;
const NOBODY: ReadonlySet<string> = new Set();
const OLD_FILE = 'boleteria/private/tickets/old.pdf';

describe('Demo (e2e)', () => {
  let ctx: TestContext;
  let reset: DemoResetService;
  let simulation: SimulationService;
  let sales: SalesSimulator;
  /** Stands in for the bucket. */
  let bucket: Set<string>;
  let oldToken: string;
  let sellerId: string;
  let stopIds: string[];
  let routeId: string;
  let layoutId: string;
  let vehicles = 0;

  beforeAll(async () => {
    ctx = await createTestApp();
    reset = ctx.app.get(DemoResetService);
    simulation = ctx.app.get(SimulationService);
    sales = ctx.app.get(SalesSimulator);
    const storage = ctx.app.get(StorageService);
    bucket = new Set([OLD_FILE]);
    let n = 0;
    vi.spyOn(storage, 'putObject').mockImplementation((area, folders) => {
      const key = `boleteria/${area}/${folders.join('/')}/${++n}.webp`;
      bucket.add(key);
      return Promise.resolve(key);
    });
    vi.spyOn(storage, 'listKeys').mockImplementation(() => Promise.resolve([...bucket]));
    vi.spyOn(storage, 'deleteObject').mockImplementation((key) => {
      bucket.delete(key);
      return Promise.resolve();
    });

    // What a visitor left behind.
    await ctx.prisma.user.deleteMany({ where: { email: 'visitante@test.com' } });
    const visitor = await createUser(ctx.prisma, 'ADMIN', { email: 'visitante@test.com' });
    oldToken = (await login(ctx, visitor.email)).token;
    // Tokens carry whole seconds: the reset has to fall in a later one.
    await new Promise((resolve) => setTimeout(resolve, 1_100));
    await reset.reset();

    sellerId = (
      await ctx.prisma.user.findUniqueOrThrow({ where: { email: demoUser('SELLER').email } })
    ).id;
    // A short line of our own, to move its trips without touching the rest.
    const p = ctx.prisma;
    const stops = await Promise.all(
      ['Uno', 'Dos', 'Tres'].map((name) =>
        p.stop.create({ data: { name, city: name, province: 'X' } }),
      ),
    );
    stopIds = stops.map((s) => s.id);
    const line = await p.line.create({ data: { code: 'T1', name: 'Prueba' } });
    routeId = (
      await p.route.create({ data: { lineId: line.id, name: 'Prueba', direction: 'OUTBOUND' } })
    ).id;
    await p.routeStop.createMany({
      data: stopIds.map((stopId, i) => ({
        routeId,
        stopId,
        stopOrder: i + 1,
        minutesFromStart: i * 30,
        dwellMinutes: i === 1 ? 5 : 0,
        fareFromStart: i * 1000,
      })),
    });
    layoutId = (
      await p.vehicle.findFirstOrThrow({
        orderBy: { capacity: 'desc' },
        select: { layoutId: true },
      })
    ).layoutId;
  }, 120_000);

  beforeEach(async () => {
    await ctx.prisma.refreshToken.deleteMany();
    ctx.app.get(SessionActivityService).closeAllBefore(new Date(0));
    ctx.mail.outbox.length = 0;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await ctx.app.close();
  });

  /** Trip with a driver and a vehicle of its own, and one passenger per segment. */
  async function createTrip(departureAt: Date) {
    const p = ctx.prisma;
    const driver = await createUser(p, 'DRIVER');
    const vehicle = await p.vehicle.create({
      data: {
        plate: `TT${String(++vehicles).padStart(3, '0')}TT`,
        internalNumber: `T${vehicles}`,
        brand: 'X',
        model: 'X',
        year: 2024,
        layoutId,
        capacity: 40,
      },
    });
    const trip = await p.trip.create({
      data: {
        routeId,
        driverId: driver.id,
        vehicleId: vehicle.id,
        serviceDate: new Date(`${dateInBuenosAires(departureAt)}T00:00:00Z`),
        departureAt,
        arrivalAt: new Date(+departureAt + 60 * MINUTE),
      },
    });
    const purchase = await p.purchase.create({
      data: {
        code: `BL-TST${String(vehicles).padStart(3, '2')}`,
        total: 1000,
        status: 'PAID',
        expiresAt: departureAt,
        paidAt: new Date(+departureAt - 60 * MINUTE),
      },
    });
    await p.ticket.createMany({
      data: [
        [1, 2],
        [1, 3],
        [2, 3],
      ].map(([from, to], i) => ({
        code: `TK-T${vehicles}${i}`,
        purchaseId: purchase.id,
        tripId: trip.id,
        seatNumber: i + 1,
        fromOrder: from!,
        toOrder: to!,
        originStopId: stopIds[from! - 1]!,
        destinationStopId: stopIds[to! - 1]!,
        price: 1000,
        status: 'CONFIRMED' as const,
        createdAt: new Date(+departureAt - 60 * MINUTE),
      })),
    });
    const plan = planTrip({
      id: trip.id,
      departureAt,
      stops: [0, 30, 60].map((minutesFromStart, i) => ({
        stopOrder: i + 1,
        minutesFromStart,
        dwellMinutes: i === 1 ? 5 : 0,
      })),
    });
    return { id: trip.id, driver, plan };
  }

  const statusOf = async (id: string) =>
    (await ctx.prisma.trip.findUniqueOrThrow({ where: { id } })).status;

  describe('reset', () => {
    it('replaces the data, and closes the sessions of before', async () => {
      const p = ctx.prisma;
      expect(await p.user.count({ where: { email: 'visitante@test.com' } })).toBe(0);
      const state = await p.demoState.findUniqueOrThrow({ where: { id: 1 } });
      expect(state.resetDay.toISOString().slice(0, 10)).toBe(dateInBuenosAires());
      await expect(reset.runIfDue()).resolves.toBe(false);

      ctx.app.get(SessionActivityService).closeAllBefore(state.resetAt);
      const auth = { Authorization: `Bearer ${oldToken}` };
      await ctx.http.get(`${API}/users`).set(auth).expect(401);
      const { token } = await login(ctx, demoUser('ADMIN').email, DEMO_PASSWORD);
      await ctx.http
        .get(`${API}/users`)
        .set({ Authorization: `Bearer ${token}` })
        .expect(200);
    });

    it('covers every province, with a bus and a driver in every trip', async () => {
      const provinces = await ctx.prisma.terminal.findMany({
        distinct: ['province'],
        select: { province: true },
      });
      expect(provinces).toHaveLength(24);
      const alone = await ctx.prisma.trip.count({
        where: { OR: [{ vehicleId: null }, { driverId: null }] },
      });
      expect(alone).toBe(0);
    });

    it('leaves the nightly generation nothing to add', async () => {
      const before = await ctx.prisma.trip.count();
      await ctx.app.get(TripGenerationJob).run();
      expect(await ctx.prisma.trip.count()).toBe(before);
    });

    it('keeps only the files the database knows', async () => {
      const files = await ctx.prisma.storedFile.findMany();
      expect(files.length).toBeGreaterThan(20);
      expect([...bucket].sort()).toEqual(files.map((f) => f.key).sort());
      expect(await ctx.prisma.vehicle.count({ where: { photoFileId: { not: null } } })).toBe(
        files.length,
      );
    });

    it('goes back to the data of before when it fails', async () => {
      const before = new Set(bucket);
      const users = await ctx.prisma.user.count();
      // Longer than the column: the insert fails halfway.
      vi.spyOn(ctx.app.get(StorageService), 'putObject').mockImplementationOnce(() => {
        const key = `boleteria/public/${'x'.repeat(400)}`;
        bucket.add(key);
        return Promise.resolve(key);
      });
      await expect(reset.reset()).rejects.toThrow();
      expect(await ctx.prisma.user.count()).toBe(users);
      expect(bucket).toEqual(before);
      expect(ctx.app.get(ResetGate).closed).toBe(false);
    }, 60_000);

    it('answers 503 meanwhile, except to the health check', async () => {
      const gate = ctx.app.get(ResetGate);
      gate.closed = true;
      try {
        const res = await ctx.http.get(`${API}/company/public`).expect(503);
        expect(res.body.message).toContain('reiniciando');
        await ctx.http.get(`${API}/health`).expect(200);
      } finally {
        gate.closed = false;
      }
    });
  });

  describe('trips', () => {
    it('takes a trip from boarding to the end, with an administrator connected', async () => {
      await login(ctx, demoUser('ADMIN').email, DEMO_PASSWORD);
      const { id, driver, plan } = await createTrip(new Date(Date.now() - 170 * MINUTE));
      const [first, second, last] = plan.stops as [
        (typeof plan.stops)[0],
        (typeof plan.stops)[0],
        (typeof plan.stops)[0],
      ];
      const tickets = () =>
        ctx.prisma.ticket.findMany({ where: { tripId: id }, orderBy: { seatNumber: 'asc' } });
      const planned = (await tickets()).map((t) => planPassenger(plan, t));
      const boarded = (i: number, status: string) => (planned[i]!.boardedAt ? status : 'NO_SHOW');

      await simulation.tick(new Date(+first.departureAt! - 1_000));
      expect(await statusOf(id)).toBe('SCHEDULED');
      expect((await tickets())[0]!.boardingStatus).toBe(
        planned[0]!.boardedAt ? 'BOARDED' : 'PENDING',
      );

      await simulation.tick(new Date(+first.departureAt! + 5_000));
      expect(await statusOf(id)).toBe('IN_PROGRESS');
      expect((await tickets()).map((t) => t.boardingStatus)).toEqual([
        boarded(0, 'BOARDED'),
        boarded(1, 'BOARDED'),
        'PENDING',
      ]);

      await simulation.tick(new Date(+second.departureAt! + 5_000));
      expect((await tickets()).map((t) => t.boardingStatus)).toEqual([
        boarded(0, 'ALIGHTED'),
        boarded(1, 'BOARDED'),
        boarded(2, 'BOARDED'),
      ]);

      await simulation.tick(new Date(+plan.finishedAt + 5_000));
      const trip = await ctx.prisma.trip.findUniqueOrThrow({
        where: { id },
        include: { stopEvents: true, incidents: true },
      });
      expect(trip.status).toBe('FINISHED');
      expect(trip.actualDepartureAt).toEqual(first.departureAt);
      expect(trip.actualArrivalAt).toEqual(last.arrivalAt);
      expect(trip.stopEvents.every((e) => e.actualArrival)).toBe(true);
      expect(trip.incidents).toHaveLength(plan.incidents.length);
      expect((await tickets()).map((t) => t.boardingStatus)).toEqual(
        [0, 1, 2].map((i) => boarded(i, 'ALIGHTED')),
      );
      const log = await ctx.prisma.auditLog.findMany({ where: { entityId: id } });
      expect(log.map((l) => l.userId)).toEqual([driver.id, driver.id]);
    });

    it('leaves alone only the driver who is connected, until they sign out', async () => {
      const departureAt = new Date(Date.now() - 20 * MINUTE);
      const mine = await createTrip(departureAt);
      const other = await createTrip(departureAt);
      const session = await login(ctx, mine.driver.email);

      await simulation.tick();
      expect(await statusOf(mine.id)).toBe('SCHEDULED');
      expect(await statusOf(other.id)).toBe('IN_PROGRESS');

      await ctx.http
        .post(`${API}/auth/logout`)
        .set('Cookie', cookiePair(session.cookies, 'bl_refresh'))
        .expect(204);
      await simulation.tick();
      expect(await statusOf(mine.id)).toBe('IN_PROGRESS');
    });

    it('goes on after 30 minutes without requests', async () => {
      const { id, driver } = await createTrip(new Date(Date.now() - 20 * MINUTE));
      await login(ctx, driver.email);
      const sessions = ctx.app.get(SessionActivityService);
      expect(await sessions.activeUserIds()).toContain(driver.id);
      expect(await sessions.activeUserIds(Date.now() + 31 * MINUTE)).not.toContain(driver.id);
      expect(await statusOf(id)).toBe('SCHEDULED');
    });
  });

  it('resolves the incidents, except those of a connected operator', async () => {
    const { id, driver } = await createTrip(new Date(Date.now() - 110 * MINUTE));
    const operators = await ctx.prisma.user.findMany({ where: { role: 'OPERATOR' } });
    operators.sort((a, b) => (a.email < b.email ? -1 : 1));
    const demo = demoUser('OPERATOR').email;
    const createdAt = new Date(Date.now() - 95 * MINUTE);
    const incidents = await ctx.prisma.incident.createManyAndReturn({
      data: Array.from({ length: 200 }, (_, i) => ({
        tripId: id,
        reportedById: driver.id,
        type: 'OTHER' as const,
        description: `Prueba ${i}`,
        createdAt,
      })),
    });
    const isDemo = (i: { id: string; createdAt: Date }) =>
      operators[planResolution(i).operator % operators.length]!.email === demo;
    const theirs = incidents.filter(isDemo);
    expect(theirs.length).toBeGreaterThan(0);

    await login(ctx, demo, DEMO_PASSWORD);
    await simulation.tick();
    const open = await ctx.prisma.incident.findMany({
      where: { resolvedAt: null, description: { startsWith: 'Prueba' } },
    });
    expect(open.map((i) => i.id).sort()).toEqual(theirs.map((i) => i.id).sort());

    await ctx.prisma.refreshToken.deleteMany();
    await simulation.tick();
    expect(
      await ctx.prisma.incident.count({
        where: { id: { in: open.map((i) => i.id) }, resolvedAt: null },
      }),
    ).toBe(0);
  });

  describe('sales', () => {
    /** An empty trip in a few days, as the simulator sees it. */
    async function tripOnSale() {
      const { id } = await createTrip(new Date(Date.now() + 5 * 24 * 60 * MINUTE));
      await ctx.prisma.ticket.deleteMany({ where: { tripId: id } });
      return ctx.prisma.trip.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          departureAt: true,
          vehicle: { select: { capacity: true } },
          route: {
            select: {
              line: { select: { code: true } },
              stops: {
                orderBy: { stopOrder: 'asc' },
                select: {
                  stopId: true,
                  stopOrder: true,
                  boardingAllowed: true,
                  alightingAllowed: true,
                  stop: { select: { city: true } },
                },
              },
            },
          },
        },
      });
    }
    const purchaseOf = (tripId: string) =>
      ctx.prisma.purchase.findFirstOrThrow({
        where: { tickets: { some: { tripId } } },
        include: { tickets: true, payments: true, refunds: true },
      });

    beforeEach(() => {
      sales.clear();
      // Guest, end to end, no second thoughts.
      sales.random = () => 0.5;
    });

    it('holds the seats and pays minutes later, without Mercado Pago or emails', async () => {
      const trip = await tripOnSale();
      const now = new Date();
      await sales.sellOnline(trip, now, NOBODY);
      expect((await purchaseOf(trip.id)).status).toBe('PENDING_PAYMENT');

      await sales.settle(new Date(+now + 6 * MINUTE), NOBODY);
      const paid = await purchaseOf(trip.id);
      expect(paid.status).toBe('PAID');
      expect(paid.buyerEmail).toMatch(/\.example$/);
      expect(paid.payments).toMatchObject([
        { provider: 'MERCADO_PAGO', status: 'APPROVED', raw: { simulated: true } },
      ]);
      expect(paid.tickets.every((t) => t.status === 'CONFIRMED' && t.qrNonce)).toBe(true);
      expect(ctx.mail.outbox).toHaveLength(0);

      // Even an administrator's refund is settled here.
      const admin = await ctx.prisma.user.findUniqueOrThrow({
        where: { email: demoUser('ADMIN').email },
      });
      await ctx.app
        .get(RefundsService)
        .cancelTickets(
          paid.code,
          { ticketCodes: paid.tickets.map((t) => t.code) },
          { user: { id: admin.id, role: 'ADMIN' } },
        );
      expect((await purchaseOf(trip.id)).refunds).toMatchObject([{ status: 'DONE' }]);
    });

    it('sells at the branch with a seller who is not connected', async () => {
      const trip = await tripOnSale();
      const sellers = await ctx.prisma.user.findMany({ where: { role: 'SELLER' } });
      const others = sellers.filter((s) => s.id !== sellerId).map((s) => s.id);

      await sales.sellAtBranch(trip, new Date(), new Set(sellers.map((s) => s.id)));
      expect(await ctx.prisma.ticket.count({ where: { tripId: trip.id } })).toBe(0);

      const now = new Date();
      await sales.sellAtBranch(trip, now, new Set(others));
      await sales.settle(new Date(+now + 3 * MINUTE), NOBODY);
      const sale = await purchaseOf(trip.id);
      expect(sale).toMatchObject({ status: 'PAID', channel: 'BOX_OFFICE', sellerId });
      const log = await ctx.prisma.auditLog.findFirstOrThrow({ where: { entityId: sale.id } });
      expect(log.userId).toBe(sellerId);
    });

    it('leaves the sale of a seller who signs in halfway', async () => {
      const trip = await tripOnSale();
      const now = new Date();
      await sales.sellAtBranch(trip, now, NOBODY);
      const { sellerId: seller } = await purchaseOf(trip.id);
      await sales.settle(new Date(+now + 3 * MINUTE), new Set([seller!]));
      expect((await purchaseOf(trip.id)).status).toBe('PENDING_PAYMENT');
    });

    it('sells about as much as the history shows', async () => {
      sales.random = Math.random;
      const before = await ctx.prisma.purchase.count();
      const start = new Date();
      start.setUTCHours(18, 0, 0, 0); // 15:00 in Argentina
      if (start < new Date()) start.setUTCDate(start.getUTCDate() + 1);
      for (let i = 0; i <= 60; i++) await sales.tick(new Date(+start + i * MINUTE), NOBODY);
      const sold = (await ctx.prisma.purchase.count()) - before;
      expect(sold).toBeGreaterThan(30);
      expect(sold).toBeLessThan(250);
    }, 60_000);
  });
});
