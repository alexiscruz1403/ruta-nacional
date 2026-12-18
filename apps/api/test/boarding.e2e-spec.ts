import { ConfigService } from '@nestjs/config';
import {
  type DriverTrip,
  type ScanResponse,
  type TripPassenger,
  type TripPassengers,
  dateInBuenosAires,
} from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newQrNonce, qrContent, qrPayload } from '../src/modules/tickets/qr';
import {
  type TestContext,
  createTestApp,
  login,
  loginAs,
  resetDatabase,
  createUser,
} from './fixtures';

const API = '/api/v1';
const MINUTE = 60_000;
const STOPS = [
  { city: 'Retiro', minutes: 0 },
  { city: 'Rosario', minutes: 240 },
  { city: 'Córdoba', minutes: 600 },
];

describe('Boarding (e2e)', () => {
  let ctx: TestContext;
  let secret: string;
  let stopIds: string[];
  let routeId: string;
  let tripId: string;
  let driver: { id: string; auth: { Authorization: string } };
  let purchaseId: string;
  let seq = 0;

  beforeAll(async () => {
    ctx = await createTestApp();
    secret = ctx.app.get(ConfigService).get<string>('SIGNING_SECRET')!;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  /** Trip of the driver departing `offset` minutes from now. */
  async function createTrip(offsetMinutes: number, driverId: string | null = driver.id) {
    const departureAt = new Date(Date.now() + offsetMinutes * MINUTE);
    const trip = await ctx.prisma.trip.create({
      data: {
        routeId,
        driverId,
        serviceDate: new Date(`${dateInBuenosAires(departureAt)}T00:00:00Z`),
        departureAt,
        arrivalAt: new Date(departureAt.getTime() + 600 * MINUTE),
      },
    });
    return trip.id;
  }

  /** Confirmed ticket with an issued QR; returns its code and the QR content. */
  async function ticket(
    seat: number,
    opts: { trip?: string; from?: number; to?: number; status?: 'CONFIRMED' | 'CANCELLED' } = {},
  ) {
    const from = opts.from ?? 1;
    const to = opts.to ?? 3;
    const nonce = newQrNonce();
    const row = await ctx.prisma.ticket.create({
      data: {
        code: `TK-T${String(++seq).padStart(5, '0')}`,
        purchaseId,
        tripId: opts.trip ?? tripId,
        seatNumber: seat,
        fromOrder: from,
        toOrder: to,
        originStopId: stopIds[from - 1]!,
        destinationStopId: stopIds[to - 1]!,
        passengerFirstName: 'Ana',
        passengerLastName: 'Pérez',
        docType: 'DNI',
        docNumber: `3012345${seat}`,
        price: 1000,
        status: opts.status ?? 'CONFIRMED',
        qrNonce: nonce,
      },
    });
    return {
      code: row.code,
      qr: qrContent('https://boleteria.example.test', qrPayload(secret, row.id, nonce)),
    };
  }

  const scan = (qr: string, stopOrder = 1, trip = tripId, auth = driver.auth) =>
    ctx.http.post(`${API}/trips/${trip}/scan`).set(auth).send({ qr, stopOrder });

  const board = (code: string, body: object, auth = driver.auth) =>
    ctx.http.patch(`${API}/tickets/${code}/boarding`).set(auth).send(body);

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
    driver = await loginAs(ctx, 'DRIVER');
    tripId = await createTrip(30);
    purchaseId = (
      await p.purchase.create({
        data: {
          code: 'BL-TEST01',
          buyerEmail: 'ana@test.com',
          total: 1000,
          status: 'PAID',
          expiresAt: new Date(),
          paidAt: new Date(),
        },
      })
    ).id;
  });

  it('lists the passengers by stop with counts', async () => {
    await ticket(1);
    await ticket(2, { from: 2, to: 3 });
    await ticket(3, { status: 'CANCELLED' });
    const res = await ctx.http
      .get(`${API}/trips/${tripId}/passengers`)
      .set(driver.auth)
      .expect(200);
    const body = res.body as TripPassengers;
    expect(body.passengers.map((p) => p.seatNumber)).toEqual([1, 2]);
    expect(body.counts).toMatchObject({ sold: 2, pending: 2, boarded: 0 });
    expect(body.stops.map((s) => [s.boarding, s.alighting])).toEqual([
      [1, 0],
      [1, 0],
      [0, 2],
    ]);
    expect(body.closedReason).toBeNull();

    const atRosario = await ctx.http
      .get(`${API}/trips/${tripId}/passengers?stopOrder=2`)
      .set(driver.auth)
      .expect(200);
    expect((atRosario.body as TripPassengers).passengers.map((p) => p.seatNumber)).toEqual([2]);
  });

  it('scans, boards after the check and then reports the ticket as already boarded', async () => {
    const t = await ticket(1);
    const first = (await scan(t.qr).expect(201)).body as ScanResponse;
    expect(first.result).toBe('OK');
    expect(first.ticket).toMatchObject({ code: t.code, seatNumber: 1, boardingStatus: 'PENDING' });

    const boarded = (await board(t.code, { status: 'BOARDED' }).expect(200)).body as TripPassenger;
    expect(boarded).toMatchObject({ boardingStatus: 'BOARDED', boardedStopOrder: 1 });

    const again = (await scan(t.qr).expect(201)).body as ScanResponse;
    expect(again.result).toBe('ALREADY_BOARDED');
    expect(again.ticket?.boardedStop).toBe('Retiro');

    const scans = await ctx.prisma.ticketScan.findMany({ orderBy: { scannedAt: 'asc' } });
    expect(scans.map((s) => s.result)).toEqual(['OK', 'ALREADY_BOARDED']);
    expect(scans.every((s) => s.scannedById === driver.id && s.stopOrder === 1)).toBe(true);
  });

  it('accepts the bare payload too', async () => {
    const t = await ticket(1);
    const payload = t.qr.split('/').pop()!;
    expect(((await scan(payload).expect(201)).body as ScanResponse).result).toBe('OK');
  });

  it('accepts the ticket code typed by hand', async () => {
    const t = await ticket(1);
    const byCode = (await scan(t.code.toLowerCase()).expect(201)).body as ScanResponse;
    expect(byCode).toMatchObject({ result: 'OK', ticket: { code: t.code } });

    const unknown = (await scan('TK-ZZZZZZ').expect(201)).body as ScanResponse;
    expect(unknown).toMatchObject({ result: 'INVALID', ticket: null });
    expect(await ctx.prisma.ticketScan.count()).toBe(2);
  });

  it('reports wrong stop, wrong trip, cancelled and invalid QRs', async () => {
    const t = await ticket(1, { from: 2 });
    expect(((await scan(t.qr, 1).expect(201)).body as ScanResponse).result).toBe('WRONG_STOP');

    const otherTrip = await createTrip(60, null);
    const other = await ticket(2, { trip: otherTrip });
    const wrongTrip = (await scan(other.qr).expect(201)).body as ScanResponse;
    expect(wrongTrip.result).toBe('WRONG_TRIP');
    expect(wrongTrip.ticket?.trip.id).toBe(otherTrip);

    const cancelled = await ticket(3, { status: 'CANCELLED' });
    expect(((await scan(cancelled.qr).expect(201)).body as ScanResponse).result).toBe('CANCELLED');

    const forged = t.qr.slice(0, -2) + (t.qr.endsWith('AA') ? 'BB' : 'AA');
    const invalid = (await scan(forged).expect(201)).body as ScanResponse;
    expect(invalid).toMatchObject({ result: 'INVALID', ticket: null });
    expect(((await scan('hola').expect(201)).body as ScanResponse).result).toBe('INVALID');

    expect(await ctx.prisma.ticketScan.count({ where: { ticketId: null } })).toBe(2);
  });

  it('lets a passenger board at another stop, undo and alight', async () => {
    const t = await ticket(1, { from: 2 });
    await board(t.code, { status: 'BOARDED', stopOrder: 3 }).expect(400);
    const b = (await board(t.code, { status: 'BOARDED', stopOrder: 1 }).expect(200))
      .body as TripPassenger;
    expect(b.boardedStopOrder).toBe(1);
    await board(t.code, { status: 'BOARDED' }).expect(400);
    const undo = (await board(t.code, { status: 'PENDING' }).expect(200)).body as TripPassenger;
    expect(undo).toMatchObject({
      boardingStatus: 'PENDING',
      boardedAt: null,
      boardedStopOrder: null,
    });
    await board(t.code, { status: 'ALIGHTED' }).expect(400);
    await board(t.code, { status: 'BOARDED' }).expect(200);
    const off = (await board(t.code, { status: 'ALIGHTED' }).expect(200)).body as TripPassenger;
    expect(off.alightedAt).not.toBeNull();
  });

  it('only opens boarding near the departure', async () => {
    const later = await createTrip(12 * 60);
    const t = await ticket(1, { trip: later });
    const res = await scan(t.qr, 1, later).expect(409);
    expect(res.body.message).toMatch(/2 horas antes/);
    await board(t.code, { status: 'BOARDED' }).expect(409);

    await ctx.prisma.trip.update({ where: { id: tripId }, data: { status: 'CANCELLED' } });
    const c = await ticket(2);
    await scan(c.qr).expect(409);
  });

  it('keeps drivers to their own trips and sellers out', async () => {
    const other = await loginAs(ctx, 'DRIVER');
    const t = await ticket(1);
    await ctx.http.get(`${API}/trips/${tripId}/passengers`).set(other.auth).expect(404);
    await scan(t.qr, 1, tripId, other.auth).expect(404);
    await board(t.code, { status: 'BOARDED' }, other.auth).expect(404);

    const seller = await loginAs(ctx, 'SELLER');
    await ctx.http.get(`${API}/trips/${tripId}/passengers`).set(seller.auth).expect(403);

    const admin = await createUser(ctx.prisma, 'ADMIN');
    const { auth } = await login(ctx, admin.email);
    await ctx.http.get(`${API}/trips/${tripId}/passengers`).set(auth).expect(200);
    await board(t.code, { status: 'BOARDED' }, auth).expect(200);
  });

  it('gives the driver the passenger counts of each trip', async () => {
    await ticket(1);
    await ticket(2, { from: 2 });
    const t = await ticket(3);
    await board(t.code, { status: 'BOARDED' }).expect(200);
    // A trip that arrived more than 2 hours ago is over for the driver.
    await createTrip(-13 * 60);
    const res = await ctx.http.get(`${API}/drivers/me/trips`).set(driver.auth).expect(200);
    const trips = res.body as DriverTrip[];
    expect(trips).toHaveLength(1);
    expect(trips[0]).toMatchObject({ id: tripId, sold: 3, boardingFirst: 2, boarded: 1 });
  });
});
