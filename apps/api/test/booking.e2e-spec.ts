import {
  type HoldResult,
  type PurchaseDetail,
  type SearchResult,
  type TripSeats,
  addDays,
  dateInBuenosAires,
  zonedToUtc,
} from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HoldExpirationJob } from '../src/modules/booking/hold-expiration.job';
import {
  type TestContext,
  cookiePair,
  createTestApp,
  loginAs,
  resetDatabase,
  setCookies,
} from './fixtures';

const API = '/api/v1';
/** Far enough ahead that every departure is in the future. */
const DAY = addDays(dateInBuenosAires(), 10);

/** Retiro → Rosario → Villa María → Córdoba, minutes and cumulative fares. */
const STOPS = [
  { city: 'Retiro', minutes: 0, fare: 0 },
  { city: 'Rosario', minutes: 240, fare: 10_000 },
  { city: 'Villa María', minutes: 420, fare: 20_000 },
  { city: 'Córdoba', minutes: 600, fare: 30_000 },
];

describe('Search, seats and holds (e2e)', () => {
  let ctx: TestContext;
  let stopIds: string[];
  let tripId: string;
  let lateTripId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    const p = ctx.prisma;
    await p.companySettings.create({
      data: { legalName: 'Ruta SA', tradeName: 'Ruta', taxId: '30-12345678-9' },
    });
    const stops = await Promise.all(
      STOPS.map((s) => p.stop.create({ data: { name: s.city, city: s.city, province: 'X' } })),
    );
    stopIds = stops.map((s) => s.id);
    const line = await p.line.create({ data: { code: 'L1', name: 'Buenos Aires - Córdoba' } });
    const route = await p.route.create({
      data: { lineId: line.id, name: 'Retiro a Córdoba', direction: 'OUTBOUND' },
    });
    await p.routeStop.createMany({
      data: STOPS.map((s, i) => ({
        routeId: route.id,
        stopId: stopIds[i]!,
        stopOrder: i + 1,
        minutesFromStart: s.minutes,
        fareFromStart: s.fare,
      })),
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
            seatType: n <= 2 ? ('CAMA' as const) : ('SEMI_CAMA' as const),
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
    const trip = async (day: string, time: string) => {
      const departureAt = zonedToUtc(day, time);
      const t = await p.trip.create({
        data: {
          routeId: route.id,
          vehicleId: vehicle.id,
          serviceDate: new Date(`${day}T00:00:00Z`),
          departureAt,
          arrivalAt: new Date(departureAt.getTime() + 600 * 60_000),
        },
      });
      return t.id;
    };
    tripId = await trip(DAY, '08:00');
    // Leaves the night before: it reaches Villa María at 05:00 of DAY.
    lateTripId = await trip(addDays(DAY, -1), '22:00');
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const hold = (seats: number[], from = 0, to = 3, trip = tripId) =>
    ctx.http
      .post(`${API}/trips/${trip}/holds`)
      .send({ fromStopId: stopIds[from], toStopId: stopIds[to], seats });

  async function holdOk(seats: number[], from = 0, to = 3) {
    const res = await hold(seats, from, to).expect(201);
    return { body: res.body as HoldResult, cookie: cookiePair(setCookies(res), 'bl_purchase') };
  }

  describe('search', () => {
    const search = (from: number, to: number, extra: Record<string, unknown> = {}) =>
      ctx.http
        .get(`${API}/search/trips`)
        .query({ origin: stopIds[from], destination: stopIds[to], date: DAY, ...extra });

    it('finds trips that go through the origin before the destination, with the segment price', async () => {
      const res = await search(1, 3).expect(200);
      const body = res.body as SearchResult;
      // The night trip reaches Rosario at 02:00 of the same day: it counts too.
      expect(body.trips.map((x) => x.tripId)).toEqual([lateTripId, tripId]);
      const t = body.trips[1];
      expect(t).toMatchObject({
        tripId,
        price: '20000.00',
        fromOrder: 2,
        toOrder: 4,
        freeSeats: 4,
        capacity: 4,
        service: 'MIXED',
        durationMinutes: 360,
      });
      expect(t!.departureAt).toBe(zonedToUtc(DAY, '12:00').toISOString());
      expect(t!.stops.map((s) => s.city)).toEqual(STOPS.map((s) => s.city));
      expect(body.days).toHaveLength(6);
      expect(body.days.find((d) => d.date === DAY)?.fromPrice).toBe('20000.00');
    });

    it('does not find the route backwards', async () => {
      const res = await search(3, 0).expect(200);
      expect((res.body as SearchResult).trips).toEqual([]);
    });

    it('counts the day of the boarding stop, past midnight included', async () => {
      const res = await search(2, 3).expect(200);
      const ids = (res.body as SearchResult).trips.map((t) => t.tripId);
      expect(ids).toEqual([lateTripId, tripId]);
    });

    it('counts free seats per segment', async () => {
      await holdOk([1, 2], 0, 1);
      const later = (await search(1, 3).expect(200)).body as SearchResult;
      expect(later.trips[0]!.freeSeats).toBe(4);
      const overlapping = (await search(0, 3).expect(200)).body as SearchResult;
      expect(overlapping.trips[0]!.freeSeats).toBe(2);
    });

    it('rejects the same stop as origin and destination', async () => {
      const res = await search(1, 1).expect(400);
      expect(res.body.details[0].path).toEqual(['destination']);
    });
  });

  describe('seat map', () => {
    it('reuses a seat sold on an earlier segment', async () => {
      await holdOk([1], 0, 1);
      const sameSegment = (
        await ctx.http.get(`${API}/trips/${tripId}/seats`).query({ from: 1, to: 3 }).expect(200)
      ).body as TripSeats;
      expect(sameSegment.seats.find((s) => s.number === 1)?.state).toBe('HELD');
      expect(sameSegment.price).toBe('20000.00');

      const after = (
        await ctx.http.get(`${API}/trips/${tripId}/seats`).query({ from: 2, to: 4 }).expect(200)
      ).body as TripSeats;
      expect(after.seats.every((s) => s.state === 'FREE')).toBe(true);
      expect(after.decks).toEqual([{ rows: 2, cols: 2 }]);
    });

    it('shows sold seats', async () => {
      const { body } = await holdOk([3]);
      await ctx.prisma.ticket.updateMany({ data: { status: 'CONFIRMED' } });
      await ctx.prisma.purchase.update({ where: { code: body.code }, data: { status: 'PAID' } });
      const map = (
        await ctx.http.get(`${API}/trips/${tripId}/seats`).query({ from: 2, to: 3 }).expect(200)
      ).body as TripSeats;
      expect(map.seats.find((s) => s.number === 3)?.state).toBe('SOLD');
    });

    it('is a 404 for a cancelled trip', async () => {
      await ctx.prisma.trip.update({ where: { id: tripId }, data: { status: 'CANCELLED' } });
      await ctx.http.get(`${API}/trips/${tripId}/seats`).query({ from: 1, to: 2 }).expect(404);
    });
  });

  describe('holds', () => {
    it('creates a pending purchase with held tickets and a cookie, not a token in the body', async () => {
      const res = await hold([1, 3]).expect(201);
      expect(Object.keys(res.body).sort()).toEqual(['code', 'expiresAt']);
      const cookie = setCookies(res).find((c) => c.startsWith('bl_purchase='))!;
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain(`Path=/api/v1/purchases/${res.body.code}`);

      const purchase = await ctx.prisma.purchase.findUniqueOrThrow({
        where: { code: res.body.code },
        include: { tickets: true },
      });
      expect(purchase.status).toBe('PENDING_PAYMENT');
      expect(purchase.total.toFixed(2)).toBe('60000.00');
      expect(purchase.tickets.map((t) => [t.seatNumber, t.status, t.price.toFixed(2)])).toEqual(
        expect.arrayContaining([
          [1, 'HELD', '30000.00'],
          [3, 'HELD', '30000.00'],
        ]),
      );
      const minutes = (+purchase.expiresAt - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(9);
      expect(minutes).toBeLessThanOrEqual(10);
    });

    it('answers 409 with the seats taken', async () => {
      await holdOk([2], 1, 2);
      const res = await hold([1, 2]).expect(409);
      expect(res.body.details).toEqual({ seats: [2] });
      expect(res.body.message).toBe('El asiento 2 ya no está libre en ese tramo. Elegí otro.');
      expect(await ctx.prisma.purchase.count()).toBe(1);
    });

    it('lets contiguous segments share a seat', async () => {
      await holdOk([1], 0, 1);
      await holdOk([1], 1, 3);
    });

    it('sells a seat exactly once under 20 simultaneous holds', async () => {
      const results = await Promise.all(Array.from({ length: 20 }, () => hold([4])));
      const statuses = results.map((r) => r.status);
      expect(statuses.filter((s) => s === 201)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(19);
      expect(await ctx.prisma.ticket.count({ where: { seatNumber: 4, status: 'HELD' } })).toBe(1);
    });

    it('validates the segment and the seats', async () => {
      await hold([1], 3, 0).expect(400);
      const res = await hold([9]).expect(400);
      expect(res.body.message).toBe('El asiento 9 no existe en este micro.');
    });

    it('frees an expired hold right away, even before the job runs', async () => {
      const { body } = await holdOk([1]);
      await ctx.prisma.purchase.update({
        where: { code: body.code },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await ctx.prisma.ticket.updateMany({ data: { holdExpiresAt: new Date(Date.now() - 1000) } });
      await holdOk([1]);
      const old = await ctx.prisma.purchase.findUniqueOrThrow({ where: { code: body.code } });
      expect(old.status).toBe('EXPIRED');
    });

    it('expires holds with the job', async () => {
      const { body } = await holdOk([1, 2]);
      const past = new Date(Date.now() - 1000);
      await ctx.prisma.purchase.update({ where: { code: body.code }, data: { expiresAt: past } });
      await ctx.prisma.ticket.updateMany({ data: { holdExpiresAt: past } });
      expect(await ctx.app.get(HoldExpirationJob).run()).toBe(2);
      expect(await ctx.prisma.ticket.count({ where: { status: 'EXPIRED' } })).toBe(2);
    });

    it('does not let operations staff hold seats', async () => {
      const op = await loginAs(ctx, 'OPERATOR');
      await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .set(op.auth)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[1], seats: [1] })
        .expect(403);
    });
  });

  describe('purchase', () => {
    const passenger = (ticketCode: string, docNumber = '38442117') => ({
      ticketCode,
      firstName: 'Lucía',
      lastName: 'Fernández',
      docType: 'DNI',
      docNumber,
    });

    it('is only visible with its cookie', async () => {
      const { body, cookie } = await holdOk([1], 1, 3);
      const res = await ctx.http
        .get(`${API}/purchases/${body.code}`)
        .set('Cookie', cookie)
        .expect(200);
      const detail = res.body as PurchaseDetail;
      expect(detail).toMatchObject({
        code: body.code,
        status: 'PENDING_PAYMENT',
        total: '20000.00',
        origin: { city: 'Rosario' },
        destination: { city: 'Córdoba' },
        buyerEmail: null,
        ownedByAccount: false,
      });
      await ctx.http.get(`${API}/purchases/${body.code}`).expect(404);
      await ctx.http
        .get(`${API}/purchases/${body.code}`)
        .set('Cookie', 'bl_purchase=otro')
        .expect(404);
      const customer = await loginAs(ctx, 'CUSTOMER');
      await ctx.http.get(`${API}/purchases/${body.code}`).set(customer.auth).expect(404);
    });

    it('saves the buyer email and the passengers', async () => {
      const { body, cookie } = await holdOk([1, 2]);
      const { tickets } = (
        await ctx.http.get(`${API}/purchases/${body.code}`).set('Cookie', cookie).expect(200)
      ).body as PurchaseDetail;
      const url = `${API}/purchases/${body.code}/passengers`;
      const missing = await ctx.http
        .put(url)
        .set('Cookie', cookie)
        .send({ passengers: tickets.map((t) => passenger(t.code)) })
        .expect(400);
      expect(missing.body.details[0].path).toEqual(['buyerEmail']);
      await ctx.http
        .put(url)
        .set('Cookie', cookie)
        .send({ buyerEmail: 'lucia@mail.com', passengers: [passenger(tickets[0]!.code)] })
        .expect(400);

      const res = await ctx.http
        .put(url)
        .set('Cookie', cookie)
        .send({
          buyerEmail: 'Lucia@Mail.com',
          passengers: tickets.map((t, i) => passenger(t.code, `3844211${i}`)),
        })
        .expect(200);
      const detail = res.body as PurchaseDetail;
      expect(detail.buyerEmail).toBe('lucia@mail.com');
      expect(detail.tickets.map((t) => t.passenger?.docNumber)).toEqual(['38442110', '38442111']);
    });

    it('uses the account email for a signed in customer', async () => {
      const customer = await loginAs(ctx, 'CUSTOMER');
      const res = await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .set(customer.auth)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[1], seats: [1] })
        .expect(201);
      const code = (res.body as HoldResult).code;
      const detail = (await ctx.http.get(`${API}/purchases/${code}`).set(customer.auth).expect(200))
        .body as PurchaseDetail;
      expect(detail.ownedByAccount).toBe(true);
      const updated = await ctx.http
        .put(`${API}/purchases/${code}/passengers`)
        .set(customer.auth)
        .send({ buyerEmail: 'otro@mail.com', passengers: [passenger(detail.tickets[0]!.code)] })
        .expect(200);
      expect((updated.body as PurchaseDetail).buyerEmail).toBe(detail.buyerEmail);
      expect(detail.buyerEmail).toMatch(/@test\.com$/);
    });

    it('releases the seats and cannot be changed afterwards', async () => {
      const { body, cookie } = await holdOk([1]);
      const res = await ctx.http
        .delete(`${API}/purchases/${body.code}/holds`)
        .set('Cookie', cookie)
        .expect(204);
      expect(setCookies(res).some((c) => c.startsWith('bl_purchase=;'))).toBe(true);
      await ctx.http
        .delete(`${API}/purchases/${body.code}/holds`)
        .set('Cookie', cookie)
        .expect(204);
      const detail = (await ctx.http.get(`${API}/purchases/${body.code}`).set('Cookie', cookie))
        .body as PurchaseDetail;
      expect(detail.status).toBe('CANCELLED');
      expect(detail.tickets[0]!.status).toBe('EXPIRED');
      await ctx.http
        .put(`${API}/purchases/${body.code}/passengers`)
        .set('Cookie', cookie)
        .send({ buyerEmail: 'a@b.com', passengers: [passenger(detail.tickets[0]!.code)] })
        .expect(409);
      await holdOk([1]);
    });

    it('expires when read after the hold ends', async () => {
      const { body, cookie } = await holdOk([1]);
      await ctx.prisma.purchase.update({
        where: { code: body.code },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      const detail = (await ctx.http.get(`${API}/purchases/${body.code}`).set('Cookie', cookie))
        .body as PurchaseDetail;
      expect(detail.status).toBe('EXPIRED');
      expect(detail.tickets[0]!.status).toBe('EXPIRED');
    });
  });

  describe('change holds', () => {
    const change = (code: string, cookie: string, seats: number[], from = 0, to = 3) =>
      ctx.http
        .put(`${API}/purchases/${code}/holds`)
        .set('Cookie', cookie)
        .send({ fromStopId: stopIds[from], toStopId: stopIds[to], seats });
    const detailOf = async (code: string, cookie: string) =>
      (await ctx.http.get(`${API}/purchases/${code}`).set('Cookie', cookie).expect(200))
        .body as PurchaseDetail;

    it('changes seats and segment, keeping the code, the passengers and the expiry', async () => {
      const { body, cookie } = await holdOk([1, 2]);
      const before = await detailOf(body.code, cookie);
      await ctx.http
        .put(`${API}/purchases/${body.code}/passengers`)
        .set('Cookie', cookie)
        .send({
          buyerEmail: 'lucia@mail.com',
          passengers: before.tickets.map((t, i) => ({
            ticketCode: t.code,
            firstName: ['Ana', 'Bruno'][i]!,
            lastName: 'Prueba',
            docType: 'DNI',
            docNumber: `3000000${i}`,
          })),
        })
        .expect(200);

      // Seat 2 is its own: asking for it again on an overlapping segment is fine.
      const res = await change(body.code, cookie, [2, 3], 1, 3).expect(200);
      expect(res.body).toEqual({ code: body.code, expiresAt: body.expiresAt });

      const after = await detailOf(body.code, cookie);
      expect(after.status).toBe('PENDING_PAYMENT');
      expect(after.buyerEmail).toBe('lucia@mail.com');
      expect(after.fromOrder).toBe(2);
      expect(after.total).toBe('40000.00');
      const held = after.tickets.filter((t) => t.status === 'HELD');
      expect(held.map((t) => t.seatNumber)).toEqual([2, 3]);
      expect(held.map((t) => t.passenger?.firstName)).toEqual(['Ana', 'Bruno']);
      // The old seats are free again for others.
      await holdOk([1]);
    });

    it('keeps the old hold when a seat was taken', async () => {
      const { body, cookie } = await holdOk([1]);
      await holdOk([3]);
      const res = await change(body.code, cookie, [3]).expect(409);
      expect((res.body as { details: { seats: number[] } }).details.seats).toEqual([3]);
      const detail = await detailOf(body.code, cookie);
      expect(detail.tickets.filter((t) => t.status === 'HELD').map((t) => t.seatNumber)).toEqual([
        1,
      ]);
    });

    it('needs the purchase cookie and a live hold', async () => {
      const { body, cookie } = await holdOk([1]);
      await ctx.http
        .put(`${API}/purchases/${body.code}/holds`)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[3], seats: [2] })
        .expect(404);
      await ctx.prisma.purchase.update({
        where: { code: body.code },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await change(body.code, cookie, [2]).expect(409);
    });
  });

  describe('trips with tickets', () => {
    it('keeps the vehicle and frees holds when the trip is cancelled', async () => {
      const admin = await loginAs(ctx, 'ADMIN');
      const { body } = await holdOk([1]);
      const other = await ctx.prisma.vehicle.findFirstOrThrow();
      const layoutId = other.layoutId;
      const second = await ctx.prisma.vehicle.create({
        data: { plate: 'ZZ999ZZ', brand: 'M', model: 'G8', year: 2022, layoutId, capacity: 4 },
      });
      const res = await ctx.http
        .patch(`${API}/trips/${tripId}/assignment`)
        .set(admin.auth)
        .send({ vehicleId: second.id, driverId: null })
        .expect(409);
      expect(res.body.message).toContain('no se puede cambiar el vehículo');

      await ctx.http
        .post(`${API}/trips/${tripId}/cancel`)
        .set(admin.auth)
        .send({ reason: 'Paro' })
        .expect(201);
      const purchase = await ctx.prisma.purchase.findUniqueOrThrow({ where: { code: body.code } });
      expect(purchase.status).toBe('CANCELLED');
    });

    it('refuses to cancel a trip with sold tickets until refunds exist', async () => {
      const admin = await loginAs(ctx, 'ADMIN');
      const { body } = await holdOk([2]);
      await ctx.prisma.ticket.updateMany({
        where: { purchase: { code: body.code } },
        data: { status: 'CONFIRMED' },
      });
      const res = await ctx.http
        .post(`${API}/trips/${tripId}/cancel`)
        .set(admin.auth)
        .send({ reason: 'Paro' })
        .expect(409);
      expect(res.body.message).toBe(
        'El viaje tiene 1 boleto vendido: todavía no se puede cancelar con reintegros.',
      );
    });
  });
});
