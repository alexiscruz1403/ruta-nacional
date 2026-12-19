import { type AddressInfo } from 'node:net';
import {
  type DriverTrip,
  type Incident,
  type IncidentList,
  RT,
  type SeatRealtimeEvent,
  type TripControlResult,
  type TripPassengers,
  type TripStatusEvent,
  type TripTimeline,
  dateInBuenosAires,
} from '@boleteria/shared';
import { type Socket, io } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type TestContext, createTestApp, loginAs, resetDatabase } from './fixtures';

const API = '/api/v1';
const MINUTE = 60_000;
const STOPS = [
  { city: 'Retiro', minutes: 0 },
  { city: 'Rosario', minutes: 240 },
  { city: 'Córdoba', minutes: 600 },
];

type Auth = { Authorization: string };

describe('Trip control (e2e)', () => {
  let ctx: TestContext;
  let stopIds: string[];
  let routeStopIds: string[];
  let routeId: string;
  let vehicleId: string;
  let tripId: string;
  let purchaseId: string;
  let driver: { id: string; auth: Auth };
  let other: { id: string; auth: Auth };
  let operator: { id: string; auth: Auth };
  let seq = 0;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  /** Replaces the current trip (a driver cannot have two that overlap). */
  async function replaceTrip(offsetMinutes: number, opts: { vehicle?: boolean } = {}) {
    await ctx.prisma.trip.delete({ where: { id: tripId } });
    return createTrip(offsetMinutes, opts);
  }

  async function createTrip(offsetMinutes: number, opts: { vehicle?: boolean } = {}) {
    const departureAt = new Date(Date.now() + offsetMinutes * MINUTE);
    const trip = await ctx.prisma.trip.create({
      data: {
        routeId,
        driverId: driver.id,
        vehicleId: opts.vehicle === false ? null : vehicleId,
        serviceDate: new Date(`${dateInBuenosAires(departureAt)}T00:00:00Z`),
        departureAt,
        arrivalAt: new Date(departureAt.getTime() + 600 * MINUTE),
      },
    });
    return trip.id;
  }

  async function ticket(seat: number, from = 1, to = 3) {
    const row = await ctx.prisma.ticket.create({
      data: {
        code: `TK-C${String(++seq).padStart(5, '0')}`,
        purchaseId,
        tripId,
        seatNumber: seat,
        fromOrder: from,
        toOrder: to,
        originStopId: stopIds[from - 1]!,
        destinationStopId: stopIds[to - 1]!,
        price: 1000,
        status: 'CONFIRMED',
      },
    });
    return row.code;
  }

  const post = (path: string, auth: Auth = driver.auth) =>
    ctx.http.post(`${API}/trips/${tripId}${path}`).set(auth);
  const arrive = (order: number, auth?: Auth) =>
    post(`/stops/${routeStopIds[order - 1]}/arrive`, auth);
  const depart = (order: number, auth?: Auth) =>
    post(`/stops/${routeStopIds[order - 1]}/depart`, auth);
  const timeline = async (auth: Auth = driver.auth) =>
    (await ctx.http.get(`${API}/trips/${tripId}/timeline`).set(auth).expect(200))
      .body as TripTimeline;
  const boarding = async (code: string) =>
    (await ctx.prisma.ticket.findUniqueOrThrow({ where: { code } })).boardingStatus;

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    const stops = await Promise.all(
      STOPS.map((s) => p.stop.create({ data: { name: s.city, city: s.city, province: 'X' } })),
    );
    stopIds = stops.map((s) => s.id);
    const line = await p.line.create({ data: { code: 'L1', name: 'Buenos Aires - Córdoba' } });
    routeId = (
      await p.route.create({
        data: { lineId: line.id, name: 'Retiro a Córdoba', direction: 'OUTBOUND' },
      })
    ).id;
    await p.routeStop.createMany({
      data: STOPS.map((s, i) => ({
        routeId,
        stopId: stopIds[i]!,
        stopOrder: i + 1,
        minutesFromStart: s.minutes,
        fareFromStart: i * 1000,
      })),
    });
    routeStopIds = (
      await p.routeStop.findMany({ where: { routeId }, orderBy: { stopOrder: 'asc' } })
    ).map((r) => r.id);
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
    vehicleId = (
      await p.vehicle.create({
        data: {
          plate: 'AB123CD',
          brand: 'M',
          model: 'G8',
          year: 2022,
          layoutId: layout.id,
          capacity: 4,
        },
      })
    ).id;
    driver = await loginAs(ctx, 'DRIVER');
    other = await loginAs(ctx, 'DRIVER');
    operator = await loginAs(ctx, 'OPERATOR');
    tripId = await createTrip(30);
    purchaseId = (
      await p.purchase.create({
        data: {
          code: 'BL-CTRL01',
          buyerEmail: 'ana@test.com',
          total: 1000,
          status: 'PAID',
          expiresAt: new Date(),
          paidAt: new Date(),
        },
      })
    ).id;
  });

  it('runs a trip: start, arrive, leave and finish, with no shows on the way', async () => {
    const atFirst = await ticket(1, 1, 3);
    const boardsFirst = await ticket(2, 1, 2);
    const atSecond = await ticket(3, 2, 3);
    const later = await ticket(4, 2, 3);
    await ctx.http
      .patch(`${API}/tickets/${boardsFirst}/boarding`)
      .set(driver.auth)
      .send({ status: 'BOARDED' })
      .expect(200);

    let tl = await timeline();
    expect(tl.next).toEqual({ kind: 'start' });
    expect(tl.currentStopOrder).toBeNull();

    const started = (await post('/start').expect(201)).body as TripControlResult;
    expect(started.noShow).toBe(1);
    expect(started.timeline.status).toBe('IN_PROGRESS');
    expect(started.timeline.next).toEqual({ kind: 'arrive', stopOrder: 2 });
    expect(await boarding(atFirst)).toBe('NO_SHOW');
    expect(await boarding(boardsFirst)).toBe('BOARDED');

    // Boarding stays open while in progress, and the list knows where the bus is.
    const list = (
      await ctx.http.get(`${API}/trips/${tripId}/passengers`).set(driver.auth).expect(200)
    ).body as TripPassengers;
    expect(list.closedReason).toBeNull();
    expect(list.currentStopOrder).toBe(1);

    await depart(2).expect(409);
    const arrived = (await arrive(2).expect(201)).body as TripControlResult;
    expect(arrived.timeline).toMatchObject({ currentStopOrder: 2, atStop: true });
    expect(arrived.timeline.next).toEqual({ kind: 'depart', stopOrder: 2 });
    await arrive(2).expect(409);

    await ctx.http
      .patch(`${API}/tickets/${atSecond}/boarding`)
      .set(driver.auth)
      .send({ status: 'BOARDED' })
      .expect(200);
    const left = (await depart(2).expect(201)).body as TripControlResult;
    expect(left.noShow).toBe(1);
    expect(await boarding(later)).toBe('NO_SHOW');
    expect(await boarding(atSecond)).toBe('BOARDED');

    await arrive(3).expect(201);
    await depart(3).expect(409);
    tl = await timeline();
    expect(tl.next).toEqual({ kind: 'finish' });
    expect(tl.actualArrivalAt).not.toBeNull();
    expect(tl.stops.every((s) => s.actualArrival)).toBe(true);

    const finished = (await post('/finish').expect(201)).body as TripControlResult;
    expect(finished.timeline.status).toBe('FINISHED');
    await post('/finish').expect(409);
    // A finished trip is closed for boarding.
    await ctx.http
      .patch(`${API}/tickets/${atSecond}/boarding`)
      .set(driver.auth)
      .send({ status: 'ALIGHTED' })
      .expect(409);
  });

  it('skips the stops in between when arriving further ahead', async () => {
    await post('/start').expect(201);
    await arrive(3).expect(201);
    const tl = await timeline();
    expect(tl.stops[1]).toMatchObject({ skipped: true, actualArrival: null });
    expect(tl.next).toEqual({ kind: 'finish' });
  });

  it('marks every pending passenger as no show when finishing early', async () => {
    const pending = await ticket(3, 2, 3);
    await post('/start').expect(201);
    const res = (await post('/finish').expect(201)).body as TripControlResult;
    expect(res.noShow).toBe(1);
    expect(await boarding(pending)).toBe('NO_SHOW');
  });

  it('keeps the real time of actions replayed by the offline queue', async () => {
    const code = await ticket(1, 1, 3);
    const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
    await post('/start')
      .send({ occurredAt: ago(20) })
      .expect(201);
    await ctx.http
      .patch(`${API}/tickets/${code}/boarding`)
      .set(driver.auth)
      .send({ status: 'BOARDED', occurredAt: ago(25) })
      .expect(200);
    await arrive(2)
      .send({ occurredAt: ago(5) })
      .expect(201);

    const tl = await timeline();
    const around = (iso: string | null, minutes: number) =>
      Math.abs(+new Date(iso!) - (Date.now() - minutes * MINUTE));
    expect(around(tl.actualDepartureAt, 20)).toBeLessThan(MINUTE);
    expect(around(tl.stops[1]!.actualArrival, 5)).toBeLessThan(MINUTE);
    const row = await ctx.prisma.ticket.findUniqueOrThrow({ where: { code } });
    expect(+row.boardedAt!).toBeLessThan(Date.now() - 24 * MINUTE);

    const incident = await ctx.http
      .post(`${API}/trips/${tripId}/incidents`)
      .set(driver.auth)
      .send({ type: 'DELAY', description: 'Piquete', occurredAt: ago(3) })
      .expect(201);
    expect(+new Date(incident.body.createdAt)).toBeLessThan(Date.now() - 2 * MINUTE);
  });

  it('rejects replayed times in the future or before boarding opens', async () => {
    const future = new Date(Date.now() + 10 * MINUTE).toISOString();
    const res = await post('/start').send({ occurredAt: future }).expect(400);
    expect(res.body.details).toEqual([
      { path: ['occurredAt'], message: 'La hora del evento no puede estar en el futuro.' },
    ]);
    // The trip leaves in 30 minutes: boarding opens 2 hours before.
    const early = new Date(Date.now() - 3 * 60 * MINUTE).toISOString();
    await post('/start').send({ occurredAt: early }).expect(400);
    await post('/start').send({ occurredAt: 'ayer' }).expect(400);
    await post('/start').expect(201);
  });

  it('checks the trip before starting it', async () => {
    tripId = await replaceTrip(300);
    expect((await post('/start').expect(409)).body.message).toMatch(/2 horas antes/);
    tripId = await replaceTrip(30, { vehicle: false });
    expect((await post('/start').expect(409)).body.message).toMatch(/Asigná vehículo/);
    tripId = await replaceTrip(30);
    await arrive(2).expect(409);
    await post('/finish').expect(409);
    await post('/start').expect(201);
    await post('/start').expect(409);
    await post(`/stops/${stopIds[1]}/arrive`).expect(400);
  });

  it('serializes two devices acting at once', async () => {
    await post('/start').expect(201);
    const [a, b] = await Promise.all([arrive(2), arrive(2)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('keeps other drivers out and lets operators act', async () => {
    await post('/start', other.auth).expect(404);
    await ctx.http.get(`${API}/trips/${tripId}/timeline`).set(other.auth).expect(404);
    await post('/start', operator.auth).expect(201);
    expect((await timeline(operator.auth)).status).toBe('IN_PROGRESS');
  });

  it('keeps a trip in progress in the driver list after its window', async () => {
    tripId = await replaceTrip(-60);
    await post('/start').expect(201);
    // Pretend the trip should have arrived long ago.
    await ctx.prisma.trip.update({
      where: { id: tripId },
      data: {
        departureAt: new Date(Date.now() - 900 * MINUTE),
        arrivalAt: new Date(Date.now() - 300 * MINUTE),
      },
    });
    const trips = (await ctx.http.get(`${API}/drivers/me/trips`).set(driver.auth).expect(200))
      .body as DriverTrip[];
    expect(trips.map((t) => t.id)).toContain(tripId);
  });

  describe('incidents', () => {
    async function photo(uploadedById: string, status: 'UPLOADED' | 'PENDING' = 'UPLOADED') {
      return ctx.prisma.storedFile.create({
        data: {
          key: `boleteria/private/incidents/${crypto.randomUUID()}.webp`,
          visibility: 'PRIVATE',
          mimeType: 'image/webp',
          sizeBytes: 100,
          status,
          uploadedById,
        },
      });
    }
    const report = (body: object, auth: Auth = driver.auth) =>
      ctx.http.post(`${API}/trips/${tripId}/incidents`).set(auth).send(body);

    it('reports with a photo, lists and resolves', async () => {
      const file = await photo(driver.id);
      const res = await report({
        type: 'MECHANICAL',
        description: 'Pinchadura',
        delayMinutes: '25',
        routeStopId: routeStopIds[1],
        fileIds: [file.id],
      }).expect(201);
      const incident = res.body as Incident;
      expect(incident).toMatchObject({
        type: 'MECHANICAL',
        delayMinutes: 25,
        stop: { name: 'Rosario' },
        resolvedAt: null,
        trip: { lineCode: 'L1', origin: 'Retiro', destination: 'Córdoba' },
      });
      expect(incident.photos[0]!.url).toContain('incidents');

      const own = (
        await ctx.http.get(`${API}/trips/${tripId}/incidents`).set(driver.auth).expect(200)
      ).body as Incident[];
      expect(own).toHaveLength(1);

      await ctx.http.get(`${API}/incidents`).set(driver.auth).expect(403);
      let list = (await ctx.http.get(`${API}/incidents?status=open`).set(operator.auth).expect(200))
        .body as IncidentList;
      expect(list.openCount).toBe(1);
      expect(list.data).toHaveLength(1);

      const resolved = (
        await ctx.http
          .patch(`${API}/incidents/${incident.id}/resolve`)
          .set(operator.auth)
          .expect(200)
      ).body as Incident;
      expect(resolved.resolvedAt).not.toBeNull();
      // Idempotent.
      await ctx.http
        .patch(`${API}/incidents/${incident.id}/resolve`)
        .set(operator.auth)
        .expect(200);
      list = (await ctx.http.get(`${API}/incidents?status=resolved`).set(operator.auth).expect(200))
        .body as IncidentList;
      expect(list).toMatchObject({ openCount: 0, meta: { total: 1 } });
    });

    it('validates the input, the photos and the access', async () => {
      await report({ type: 'DELAY', description: '' }).expect(400);
      await report({ type: 'DELAY', description: 'x', routeStopId: stopIds[0] }).expect(400);
      const pending = await photo(driver.id, 'PENDING');
      await report({ type: 'DELAY', description: 'x', fileIds: [pending.id] }).expect(400);
      const foreign = await photo(other.id);
      await report({ type: 'DELAY', description: 'x', fileIds: [foreign.id] }).expect(400);
      await report({ type: 'DELAY', description: 'x' }, other.auth).expect(404);
      await ctx.prisma.trip.update({ where: { id: tripId }, data: { status: 'CANCELLED' } });
      await report({ type: 'DELAY', description: 'x' }).expect(409);
    });
  });

  describe('realtime', () => {
    let url: string;
    const sockets: Socket[] = [];

    beforeAll(async () => {
      await ctx.app.listen(0);
      const { port } = ctx.app.getHttpServer().address() as AddressInfo;
      url = `http://127.0.0.1:${port}/rt`;
    });

    afterAll(() => {
      for (const s of sockets) s.disconnect();
    });

    async function connect(token?: string) {
      const socket = io(url, {
        path: '/socket.io',
        addTrailingSlash: false,
        transports: ['websocket'],
        auth: token ? { token } : {},
        forceNew: true,
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      return socket;
    }

    const join = (socket: Socket) =>
      socket.emitWithAck(RT.join, { tripId }) as Promise<{ ok: boolean; tracking: boolean }>;

    function next<T>(socket: Socket, event: string, ms = 2000): Promise<T | null> {
      return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), ms);
        socket.once(event, (payload: T) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
    }

    const tokenOf = (auth: Auth) => auth.Authorization.replace('Bearer ', '');

    it('sends seat changes to anyone and the trip status only to staff', async () => {
      const anon = await connect();
      const staff = await connect(tokenOf(operator.auth));
      const stranger = await connect(tokenOf(other.auth));
      expect(await join(anon)).toEqual({ ok: true, tracking: false });
      expect(await join(staff)).toEqual({ ok: true, tracking: true });
      expect(await join(stranger)).toEqual({ ok: true, tracking: false });
      expect(await anon.emitWithAck(RT.join, { tripId: 'nope' })).toEqual({
        ok: false,
        tracking: false,
      });

      const held = next<SeatRealtimeEvent>(anon, RT.seatHeld);
      await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[2], seats: [2] })
        .expect(201);
      expect(await held).toEqual({ tripId, seats: [2], segment: [1, 3] });

      const staffStatus = next<TripStatusEvent>(staff, RT.tripStatus);
      const anonStatus = next<TripStatusEvent>(anon, RT.tripStatus, 500);
      const strangerStatus = next<TripStatusEvent>(stranger, RT.tripStatus, 500);
      await post('/start').expect(201);
      expect(await staffStatus).toMatchObject({ tripId, status: 'IN_PROGRESS', currentStop: 1 });
      expect(await anonStatus).toBeNull();
      expect(await strangerStatus).toBeNull();
    });
  });
});
