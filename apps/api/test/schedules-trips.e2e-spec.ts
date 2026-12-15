import { type Role, addDays, dateInBuenosAires, weekdayOf, zonedToUtc } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type LoggedIn, type TestContext, createTestApp, loginAs, resetDatabase } from './fixtures';

const API = '/api/v1';
/** A day far enough ahead that every departure is in the future. */
const DAY = addDays(dateInBuenosAires(), 10);
/** The route of the tests takes 4 hours from first to last stop. */
const DURATION_MIN = 240;

describe('Schedules and trips (e2e)', () => {
  let ctx: TestContext;
  let as: Record<Role, LoggedIn & { id: string }>;
  let routeId: string;
  let vehicleId: string;
  let driverId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    as = {
      ADMIN: await loginAs(ctx, 'ADMIN'),
      OPERATOR: await loginAs(ctx, 'OPERATOR'),
      SELLER: await loginAs(ctx, 'SELLER'),
      DRIVER: await loginAs(ctx, 'DRIVER'),
      CUSTOMER: await loginAs(ctx, 'CUSTOMER'),
    };
    routeId = await createRoute();
    vehicleId = await createVehicle('AB123CD');
    driverId = as.DRIVER.id;
    await setLicense(driverId, addDays(DAY, 365));
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  async function createRoute(): Promise<string> {
    const p = ctx.prisma;
    const stops = await Promise.all(
      ['Retiro', 'Rosario', 'Córdoba'].map((city) =>
        p.stop.create({ data: { name: city, city, province: 'Buenos Aires' } }),
      ),
    );
    const line = await p.line.create({ data: { code: 'L1', name: 'Buenos Aires - Córdoba' } });
    const route = await p.route.create({
      data: { lineId: line.id, name: 'Retiro a Córdoba', direction: 'OUTBOUND' },
    });
    await p.routeStop.createMany({
      data: stops.map((s, i) => ({
        routeId: route.id,
        stopId: s.id,
        stopOrder: i + 1,
        minutesFromStart: (i * DURATION_MIN) / 2,
        dwellMinutes: i === 1 ? 10 : 0,
        fareFromStart: i * 10_000,
      })),
    });
    return route.id;
  }

  async function createVehicle(plate: string, status: 'ACTIVE' | 'MAINTENANCE' = 'ACTIVE') {
    const layout = await ctx.prisma.seatLayout.create({
      data: {
        name: `Plano ${plate}`,
        decks: { create: { deck: 1, rows: 1, cols: 1 } },
        seats: { create: { seatNumber: 1, deck: 1, row: 1, col: 1, seatType: 'SEMI_CAMA' } },
      },
    });
    const v = await ctx.prisma.vehicle.create({
      data: {
        plate,
        brand: 'Marcopolo',
        model: 'G8',
        year: 2022,
        layoutId: layout.id,
        capacity: 1,
        status,
      },
    });
    return v.id;
  }

  async function setLicense(userId: string, expiresAt: string) {
    await ctx.prisma.driverProfile.upsert({
      where: { userId },
      create: {
        userId,
        licenseNumber: `LIC-${userId.slice(0, 8)}`,
        licenseExpiresAt: new Date(`${expiresAt}T00:00:00Z`),
      },
      update: { licenseExpiresAt: new Date(`${expiresAt}T00:00:00Z`) },
    });
  }

  const fixed = (overrides: Record<string, unknown> = {}) => ({
    routeId,
    kind: 'FIXED',
    firstDeparture: '07:30',
    daysOfWeek: 127,
    validFrom: DAY,
    validTo: addDays(DAY, 60),
    ...overrides,
  });

  const frequency = (overrides: Record<string, unknown> = {}) =>
    fixed({
      kind: 'FREQUENCY',
      firstDeparture: '06:00',
      lastDeparture: '08:00',
      frequencyMinutes: 60,
      ...overrides,
    });

  async function createSchedule(body: Record<string, unknown>): Promise<string> {
    const res = await ctx.http
      .post(`${API}/schedules`)
      .set(as.OPERATOR.auth)
      .send(body)
      .expect(201);
    return res.body.id as string;
  }

  function generate(scheduleIds: string[], from: string, to: string, dryRun = false) {
    return ctx.http
      .post(`${API}/schedules/generate-trips`)
      .set(as.OPERATOR.auth)
      .send({ scheduleIds, from, to, dryRun });
  }

  async function trips() {
    return ctx.prisma.trip.findMany({ orderBy: { departureAt: 'asc' } });
  }

  describe('permissions (SPEC §4)', () => {
    it('schedules are for admins and operations; sellers only read trips', async () => {
      await ctx.http.get(`${API}/schedules`).set(as.ADMIN.auth).expect(200);
      await ctx.http.get(`${API}/schedules`).set(as.SELLER.auth).expect(403);
      await ctx.http.post(`${API}/schedules`).set(as.SELLER.auth).send(fixed()).expect(403);
      await ctx.http.get(`${API}/trips`).set(as.SELLER.auth).expect(200);
      await ctx.http.get(`${API}/trips`).set(as.CUSTOMER.auth).expect(403);
      await ctx.http.get(`${API}/trips`).expect(401);
    });

    it('a driver only opens the trips assigned to them', async () => {
      const id = await createSchedule(fixed({ defaultDriverId: driverId }));
      await generate([id], DAY, DAY).expect(200);
      const other = await createSchedule(fixed({ firstDeparture: '20:00' }));
      await generate([other], DAY, DAY).expect(200);
      const [mine, notMine] = await trips();
      expect(mine!.driverId).toBe(driverId);
      await ctx.http.get(`${API}/trips/${mine!.id}`).set(as.DRIVER.auth).expect(200);
      await ctx.http.get(`${API}/trips/${notMine!.id}`).set(as.DRIVER.auth).expect(404);
      await ctx.http
        .post(`${API}/trips/${mine!.id}/cancel`)
        .set(as.DRIVER.auth)
        .send({ reason: 'x' })
        .expect(403);
    });
  });

  describe('schedules', () => {
    it('stores a frequency schedule and lists it with its route', async () => {
      await createSchedule(frequency({ daysOfWeek: 31, defaultVehicleId: vehicleId }));
      const res = await ctx.http.get(`${API}/schedules`).set(as.OPERATOR.auth).expect(200);
      expect(res.body.data[0]).toMatchObject({
        kind: 'FREQUENCY',
        firstDeparture: '06:00',
        lastDeparture: '08:00',
        frequencyMinutes: 60,
        daysOfWeek: 31,
        lineCode: 'L1',
        origin: 'Retiro',
        destination: 'Córdoba',
        durationMinutes: DURATION_MIN,
        defaultVehicleLabel: 'AB123CD',
        generatedUntil: null,
      });
    });

    it('rejects a frequency without its last departure and a route without stops', async () => {
      const res = await ctx.http
        .post(`${API}/schedules`)
        .set(as.OPERATOR.auth)
        .send(frequency({ lastDeparture: '' }))
        .expect(400);
      expect(res.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['lastDeparture'] })]),
      );
      const line = await ctx.prisma.line.create({ data: { code: 'L9', name: 'Vacía' } });
      const empty = await ctx.prisma.route.create({
        data: { lineId: line.id, name: 'Sin paradas', direction: 'OUTBOUND' },
      });
      await ctx.http
        .post(`${API}/schedules`)
        .set(as.OPERATOR.auth)
        .send(fixed({ routeId: empty.id }))
        .expect(400);
    });

    it('deactivating keeps the schedule and its trips', async () => {
      const id = await createSchedule(fixed());
      await generate([id], DAY, DAY).expect(200);
      await ctx.http.delete(`${API}/schedules/${id}`).set(as.OPERATOR.auth).expect(204);
      expect((await ctx.prisma.schedule.findUniqueOrThrow({ where: { id } })).active).toBe(false);
      expect(await trips()).toHaveLength(1);
    });
  });

  describe('trip generator', () => {
    it('previews, creates and is idempotent', async () => {
      const id = await createSchedule(frequency());
      const preview = await generate([id], DAY, addDays(DAY, 2), true).expect(200);
      expect(preview.body).toMatchObject({ dryRun: true, created: 9, existing: 0 });
      expect(await trips()).toHaveLength(0);

      const first = await generate([id], DAY, addDays(DAY, 2)).expect(200);
      expect(first.body).toMatchObject({ created: 9, existing: 0, unassigned: 9 });
      const created = await trips();
      expect(created).toHaveLength(9);
      expect(created[0]!.departureAt.toISOString()).toBe(zonedToUtc(DAY, '06:00').toISOString());
      expect(created[0]!.arrivalAt.getTime() - created[0]!.departureAt.getTime()).toBe(
        DURATION_MIN * 60_000,
      );

      const again = await generate([id], DAY, addDays(DAY, 2)).expect(200);
      expect(again.body).toMatchObject({ created: 0, existing: 9 });
      expect(await trips()).toHaveLength(9);

      const schedule = await ctx.http
        .get(`${API}/schedules/${id}`)
        .set(as.OPERATOR.auth)
        .expect(200);
      expect(schedule.body.generatedUntil).toBe(addDays(DAY, 2));
    });

    it('only uses the days of the mask and the validity', async () => {
      const weekday = weekdayOf(DAY);
      const id = await createSchedule(
        fixed({ daysOfWeek: 1 << weekday, validTo: addDays(DAY, 20) }),
      );
      const res = await generate([id], DAY, addDays(DAY, 27)).expect(200);
      // Same weekday as DAY: DAY, +7 and +14 (the +21 falls outside the validity).
      expect(res.body.created).toBe(3);
      expect((await trips()).map((t) => t.serviceDate.toISOString().slice(0, 10))).toEqual([
        DAY,
        addDays(DAY, 7),
        addDays(DAY, 14),
      ]);
    });

    it('a frequency past midnight leaves the early hours on the next calendar day', async () => {
      // Only the weekday of DAY: its service runs 22:00 to 01:00 and ends the day after.
      const id = await createSchedule(
        frequency({
          firstDeparture: '22:00',
          lastDeparture: '01:00',
          daysOfWeek: 1 << weekdayOf(DAY),
        }),
      );
      const res = await generate([id], DAY, addDays(DAY, 1)).expect(200);
      expect(res.body.created).toBe(4);
      const created = await trips();
      expect(
        created.map(
          (t) => `${t.serviceDate.toISOString().slice(0, 10)} ${t.departureAt.toISOString()}`,
        ),
      ).toEqual(
        [
          [DAY, '22:00'],
          [DAY, '23:00'],
          [addDays(DAY, 1), '00:00'],
          [addDays(DAY, 1), '01:00'],
        ].map(([day, time]) => `${day} ${zonedToUtc(day!, time!).toISOString()}`),
      );

      await ctx.http
        .post(`${API}/schedules`)
        .set(as.OPERATOR.auth)
        .send(frequency({ firstDeparture: '22:00', lastDeparture: '22:00' }))
        .expect(400);
    });

    it('takes the defaults only where they are free', async () => {
      const id = await createSchedule(
        frequency({ defaultVehicleId: vehicleId, defaultDriverId: driverId }),
      );
      const res = await generate([id], DAY, DAY).expect(200);
      // 06:00 takes them; 07:00 and 08:00 overlap the 4 hour trip.
      expect(res.body).toMatchObject({ created: 3, unassigned: 2 });
      const [a, b, c] = await trips();
      expect([a!.vehicleId, a!.driverId]).toEqual([vehicleId, driverId]);
      expect([b!.vehicleId, c!.driverId]).toEqual([null, null]);
    });

    it('validates the range', async () => {
      const id = await createSchedule(fixed());
      await generate([id], DAY, addDays(DAY, 90)).expect(400);
      await ctx.http
        .post(`${API}/schedules/${id}/generate-trips`)
        .set(as.OPERATOR.auth)
        .send({ from: DAY, to: addDays(DAY, 1) })
        .expect(200);
      expect(await trips()).toHaveLength(2);
    });
  });

  describe('assignment', () => {
    async function twoOverlappingTrips() {
      const id = await createSchedule(frequency({ lastDeparture: '07:00' }));
      await generate([id], DAY, DAY).expect(200);
      const [a, b] = await trips();
      return { a: a!, b: b! };
    }

    const assign = (tripId: string, body: Record<string, unknown>) =>
      ctx.http.patch(`${API}/trips/${tripId}/assignment`).set(as.OPERATOR.auth).send(body);

    it('assigns, and rejects the same vehicle on an overlapping trip', async () => {
      const { a, b } = await twoOverlappingTrips();
      const ok = await assign(a.id, { vehicleId, driverId }).expect(200);
      expect(ok.body.vehicle.plate).toBe('AB123CD');
      expect(ok.body.driver.id).toBe(driverId);

      const res = await assign(b.id, { vehicleId, driverId: null }).expect(400);
      expect(res.body.details).toEqual([
        { path: ['vehicleId'], message: expect.stringContaining('Ya tiene el viaje L1') },
      ]);

      const options = await ctx.http
        .get(`${API}/trips/${b.id}/assignment-options`)
        .set(as.OPERATOR.auth)
        .expect(200);
      const v = options.body.vehicles.find((o: { id: string }) => o.id === vehicleId);
      expect(v.issue).toMatchObject({ code: 'overlap', conflictTripId: a.id });
    });

    it('rejects a vehicle in maintenance and an expired license', async () => {
      const { a } = await twoOverlappingTrips();
      const inShop = await createVehicle('XY987ZW', 'MAINTENANCE');
      await setLicense(driverId, addDays(DAY, -1));
      const res = await assign(a.id, { vehicleId: inShop, driverId }).expect(400);
      expect(res.body.details).toEqual([
        { path: ['vehicleId'], message: 'El vehículo está en taller.' },
        { path: ['driverId'], message: 'La licencia del conductor está vencida.' },
      ]);
    });

    it('the database refuses overlaps even if the service is skipped', async () => {
      const { a, b } = await twoOverlappingTrips();
      await ctx.prisma.trip.update({ where: { id: a.id }, data: { driverId } });
      await expect(
        ctx.prisma.trip.update({ where: { id: b.id }, data: { driverId } }),
      ).rejects.toThrow();
    });

    it('two simultaneous assignments of the same driver: only one wins', async () => {
      const { a, b } = await twoOverlappingTrips();
      const results = await Promise.all([
        assign(a.id, { vehicleId: null, driverId }),
        assign(b.id, { vehicleId: null, driverId }),
      ]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses[0]).toBe(200);
      expect([400, 409]).toContain(statuses[1]);
      expect(await ctx.prisma.trip.count({ where: { driverId } })).toBe(1);
    });

    it('cancelling a trip frees its vehicle', async () => {
      const { a, b } = await twoOverlappingTrips();
      await assign(a.id, { vehicleId, driverId: null }).expect(200);
      const cancelled = await ctx.http
        .post(`${API}/trips/${a.id}/cancel`)
        .set(as.OPERATOR.auth)
        .send({ reason: 'Corte de ruta' })
        .expect(201);
      expect(cancelled.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Corte de ruta' });
      await assign(b.id, { vehicleId, driverId: null }).expect(200);
      await ctx.http
        .post(`${API}/trips/${a.id}/cancel`)
        .set(as.OPERATOR.auth)
        .send({ reason: 'x' })
        .expect(409);
      await assign(a.id, { vehicleId: null, driverId: null }).expect(409);
    });
  });

  describe('trips', () => {
    it('creates an extra trip with estimated stop times', async () => {
      const res = await ctx.http
        .post(`${API}/trips`)
        .set(as.OPERATOR.auth)
        .send({ routeId, date: DAY, time: '06:00', vehicleId, driverId })
        .expect(201);
      expect(res.body).toMatchObject({ scheduleId: null, lineCode: 'L1', status: 'SCHEDULED' });
      const start = zonedToUtc(DAY, '06:00').getTime();
      expect(
        res.body.stops.map((s: { arrivalAt: string; departureAt: string }) => [
          Date.parse(s.arrivalAt) - start,
          Date.parse(s.departureAt) - start,
        ]),
      ).toEqual([
        [0, 0],
        [120 * 60_000, 130 * 60_000],
        [240 * 60_000, 240 * 60_000],
      ]);

      const mine = await ctx.http.get(`${API}/drivers/me/trips`).set(as.DRIVER.auth).expect(200);
      expect(mine.body).toEqual([]); // DAY is 10 days ahead, outside the driver's week

      await ctx.http
        .post(`${API}/trips`)
        .set(as.OPERATOR.auth)
        .send({ routeId, date: addDays(dateInBuenosAires(), -1), time: '06:00' })
        .expect(400);
    });

    it('filters the list by day and by missing assignment', async () => {
      const id = await createSchedule(
        frequency({ defaultVehicleId: vehicleId, defaultDriverId: driverId }),
      );
      await generate([id], DAY, addDays(DAY, 1)).expect(200);
      const day = await ctx.http
        .get(`${API}/trips`)
        .query({ from: DAY, to: DAY })
        .set(as.SELLER.auth)
        .expect(200);
      expect(day.body.meta.total).toBe(3);
      const unassigned = await ctx.http
        .get(`${API}/trips`)
        .query({ unassigned: 'true' })
        .set(as.OPERATOR.auth)
        .expect(200);
      expect(unassigned.body.meta.total).toBe(4);
      expect(unassigned.body.data[0]).toMatchObject({ origin: 'Retiro', destination: 'Córdoba' });
    });
  });

  describe('editing a schedule with applyToGeneratedTrips', () => {
    it('moves the future trips to the new time only when asked', async () => {
      const id = await createSchedule(fixed());
      await generate([id], DAY, addDays(DAY, 2)).expect(200);
      const at = (time: string) => zonedToUtc(DAY, time).toISOString();

      await ctx.http
        .patch(`${API}/schedules/${id}`)
        .set(as.OPERATOR.auth)
        .send({ ...fixed({ firstDeparture: '08:00' }), routeId: undefined })
        .expect(200);
      expect((await trips())[0]!.departureAt.toISOString()).toBe(at('07:30'));

      await ctx.http
        .patch(`${API}/schedules/${id}`)
        .set(as.OPERATOR.auth)
        .send({
          ...fixed({ firstDeparture: '08:00', defaultVehicleId: vehicleId }),
          routeId: undefined,
          applyToGeneratedTrips: true,
        })
        .expect(200);
      const rebuilt = await trips();
      expect(rebuilt).toHaveLength(3);
      expect(rebuilt[0]!.departureAt.toISOString()).toBe(at('08:00'));
      expect(rebuilt.every((t) => t.vehicleId === vehicleId)).toBe(true);
    });

    it('keeps trips assigned by hand', async () => {
      const id = await createSchedule(fixed());
      await generate([id], DAY, DAY).expect(200);
      const [trip] = await trips();
      await ctx.http
        .patch(`${API}/trips/${trip!.id}/assignment`)
        .set(as.OPERATOR.auth)
        .send({ vehicleId, driverId: null })
        .expect(200);
      await ctx.http
        .patch(`${API}/schedules/${id}`)
        .set(as.OPERATOR.auth)
        .send({
          ...fixed({ defaultDriverId: driverId }),
          routeId: undefined,
          applyToGeneratedTrips: true,
        })
        .expect(200);
      const [kept] = await trips();
      expect(kept!.id).toBe(trip!.id);
      expect(kept!.vehicleId).toBe(vehicleId);
    });
  });
});
