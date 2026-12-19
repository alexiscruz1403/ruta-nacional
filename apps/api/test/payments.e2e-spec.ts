import {
  type AuditLogEntry,
  type CancelResult,
  type CheckoutResult,
  type HoldResult,
  type Paginated,
  type PurchaseDetail,
  type PurchaseListItem,
  type SimulatedOrder,
  type TicketVerification,
  addDays,
  dateInBuenosAires,
  zonedToUtc,
} from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HoldExpirationJob } from '../src/modules/booking/hold-expiration.job';
import {
  MERCADO_PAGO_CLIENT,
  type SimulatedMercadoPagoClient,
} from '../src/modules/payments/mercado-pago.client';
import { signWebhook } from '../src/modules/payments/webhook-signature';
import {
  type TestContext,
  TEST_PASSWORD,
  cookiePair,
  createTestApp,
  createUser,
  lastMailToken,
  login,
  loginAs,
  resetDatabase,
  setCookies,
} from './fixtures';

const API = '/api/v1';
const DAY = addDays(dateInBuenosAires(), 10);
const WEBHOOK_SECRET = 'test-webhook-secret';

const STOPS = [
  { city: 'Retiro', minutes: 0, fare: 0 },
  { city: 'Rosario', minutes: 240, fare: 10_000 },
  { city: 'Córdoba', minutes: 600, fare: 30_000 },
];

const PASSENGER = { firstName: 'Ana', lastName: 'Pérez', docType: 'DNI', docNumber: '30123456' };

describe('Payments and tickets (e2e)', () => {
  let ctx: TestContext;
  let stopIds: string[];
  let tripId: string;
  let branchId: string;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.mail.outbox.length = 0;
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
    const departureAt = zonedToUtc(DAY, '08:00');
    tripId = (
      await p.trip.create({
        data: {
          routeId: route.id,
          vehicleId: vehicle.id,
          serviceDate: new Date(`${DAY}T00:00:00Z`),
          departureAt,
          arrivalAt: new Date(departureAt.getTime() + 600 * 60_000),
        },
      })
    ).id;
    branchId = (await p.branch.create({ data: { name: 'Retiro', city: 'CABA', address: 'X' } })).id;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  const simulator = () => ctx.app.get<SimulatedMercadoPagoClient>(MERCADO_PAGO_CLIENT);

  /** Anonymous hold with passengers ready to pay. */
  async function pendingPurchase(
    seats: number[],
    email = 'ana@test.com',
    auth?: { Authorization: string },
  ) {
    const req = ctx.http
      .post(`${API}/trips/${tripId}/holds`)
      .send({ fromStopId: stopIds[0], toStopId: stopIds[2], seats });
    if (auth) req.set(auth);
    const res = await req.expect(201);
    const { code } = res.body as HoldResult;
    const cookie = cookiePair(setCookies(res), 'bl_purchase');
    const detail = (
      await ctx.http.get(`${API}/purchases/${code}`).set('Cookie', cookie).expect(200)
    ).body as PurchaseDetail;
    const put = ctx.http
      .put(`${API}/purchases/${code}/passengers`)
      .set('Cookie', cookie)
      .send({
        buyerEmail: email,
        passengers: detail.tickets.map((t, i) => ({
          ...PASSENGER,
          docNumber: `3012345${i}`,
          ticketCode: t.code,
        })),
      });
    if (auth) put.set(auth);
    await put.expect(200);
    return { code, cookie };
  }

  async function checkout(code: string, cookie: string): Promise<string> {
    const res = await ctx.http
      .post(`${API}/purchases/${code}/checkout`)
      .set('Cookie', cookie)
      .expect(201);
    const { checkoutUrl } = res.body as CheckoutResult;
    return checkoutUrl.split('/').at(-1)!;
  }

  const settle = (orderId: string, outcome: 'approve' | 'reject') =>
    ctx.http.post(`${API}/payments/simulator/${orderId}/${outcome}`).expect(200);

  async function paidPurchase(seats: number[], email?: string) {
    const p = await pendingPurchase(seats, email);
    const orderId = await checkout(p.code, p.cookie);
    await settle(orderId, 'approve');
    return { ...p, orderId };
  }

  const getPurchase = (code: string, cookie: string) =>
    ctx.http.get(`${API}/purchases/${code}`).set('Cookie', cookie);

  describe('online payment', () => {
    it('pays in the simulator, confirms the tickets and emails them with the PDF', async () => {
      const { code, cookie } = await pendingPurchase([1, 2]);
      const orderId = await checkout(code, cookie);
      expect(orderId).toMatch(/^ORDSIM/);
      // A double click gets the same order.
      expect(await checkout(code, cookie)).toBe(orderId);

      const order = (await ctx.http.get(`${API}/payments/simulator/${orderId}`).expect(200))
        .body as SimulatedOrder;
      expect(order).toMatchObject({ purchaseCode: code, total: '60000.00', status: 'created' });

      await settle(orderId, 'approve');
      const detail = (await getPurchase(code, cookie).expect(200)).body as PurchaseDetail;
      expect(detail.status).toBe('PAID');
      expect(detail.tickets.every((t) => t.status === 'CONFIRMED' && t.qr)).toBe(true);
      expect(detail.payment).toMatchObject({ provider: 'MERCADO_PAGO', state: 'ACCEPTED' });
      expect(detail.cancellation).toEqual({ cancelMinHours: 24, refundPercent: '80.00' });

      const mail = ctx.mail.outbox.at(-1)!;
      expect(mail.to).toBe('ana@test.com');
      expect(mail.attachments?.map((a) => a.filename)).toEqual(
        detail.tickets.map((t) => `boleto-${t.code}.pdf`),
      );
      expect(mail.attachments?.[0]?.content.subarray(0, 4).toString()).toBe('%PDF');
      expect(mail.text).toContain(`/compra/${code}?t=`);
    });

    it('keeps the purchase waiting after a rejected payment, so the buyer can retry', async () => {
      const { code, cookie } = await pendingPurchase([1]);
      const orderId = await checkout(code, cookie);
      await settle(orderId, 'reject');
      const detail = (await getPurchase(code, cookie).expect(200)).body as PurchaseDetail;
      expect(detail.status).toBe('PENDING_PAYMENT');
      expect(detail.payment?.state).toBe('REJECTED');
      // Retrying gives a new order: the rejected one cannot be paid again.
      const retry = await checkout(code, cookie);
      expect(retry).not.toBe(orderId);
      expect(await checkout(code, cookie)).toBe(retry);
      await settle(retry, 'approve');
      expect(((await getPurchase(code, cookie)).body as PurchaseDetail).status).toBe('PAID');
    });

    it('refuses to pay before the passengers are complete', async () => {
      const res = await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[2], seats: [3] })
        .expect(201);
      const { code } = res.body as HoldResult;
      const cookie = cookiePair(setCookies(res), 'bl_purchase');
      await ctx.http.post(`${API}/purchases/${code}/checkout`).set('Cookie', cookie).expect(400);
    });
  });

  describe('webhook', () => {
    const notify = (orderId: string, secret = WEBHOOK_SECRET) =>
      ctx.http
        .post(`${API}/payments/webhooks/mercadopago`)
        .query({ 'data.id': orderId, type: 'order' })
        .set('x-request-id', 'req-1')
        .set('x-signature', signWebhook(secret, orderId, 'req-1', Date.now()))
        .send({ type: 'order', action: 'order.processed', data: { id: orderId } });

    it('reconciles a signed notification once, however many times it arrives', async () => {
      const { code, cookie } = await pendingPurchase([1]);
      const orderId = await checkout(code, cookie);
      simulator().settle(orderId, 'approve');
      await notify(orderId).expect(200);
      await notify(orderId).expect(200);
      const purchase = await ctx.prisma.purchase.findUniqueOrThrow({
        where: { code },
        include: { payments: true },
      });
      expect(purchase.status).toBe('PAID');
      expect(purchase.payments).toHaveLength(1);
      expect(ctx.mail.outbox.filter((m) => m.subject.includes(code))).toHaveLength(1);
    });

    it('refuses a wrong signature', async () => {
      const { code, cookie } = await pendingPurchase([1]);
      const orderId = await checkout(code, cookie);
      simulator().settle(orderId, 'approve');
      await notify(orderId, 'another-secret').expect(401);
      const purchase = await ctx.prisma.purchase.findUniqueOrThrow({ where: { code } });
      expect(purchase.status).toBe('PENDING_PAYMENT');
    });
  });

  describe('late payment', () => {
    async function expire(code: string) {
      await ctx.prisma.purchase.update({
        where: { code },
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await ctx.prisma.ticket.updateMany({
        where: { purchase: { code } },
        data: { holdExpiresAt: new Date(Date.now() - 1000) },
      });
      await ctx.app.get(HoldExpirationJob).run();
    }

    it('revives the seats when they are still free', async () => {
      const { code, cookie } = await pendingPurchase([1]);
      const orderId = await checkout(code, cookie);
      await expire(code);
      await settle(orderId, 'approve');
      const detail = (await getPurchase(code, cookie).expect(200)).body as PurchaseDetail;
      expect(detail.status).toBe('PAID');
      expect(detail.tickets[0]?.status).toBe('CONFIRMED');
    });

    it('gives everything back when the seat was sold meanwhile', async () => {
      const { code, cookie } = await pendingPurchase([1]);
      const orderId = await checkout(code, cookie);
      await expire(code);
      await paidPurchase([1], 'otro@test.com');
      await settle(orderId, 'approve');

      const detail = (await getPurchase(code, cookie).expect(200)).body as PurchaseDetail;
      expect(detail.status).toBe('REFUNDED');
      expect(detail.refunds).toMatchObject([
        { amount: '30000.00', status: 'DONE', automatic: true },
      ]);
      expect(ctx.mail.outbox.at(-1)?.subject).toContain('Te devolvimos el pago');
    });
  });

  describe('email link and tickets', () => {
    it('opens the purchase from the signed link and refuses a tampered one', async () => {
      const { code } = await paidPurchase([1]);
      const token = /\?t=([\w-]+)/.exec(ctx.mail.outbox.at(-1)!.text)![1]!;

      await ctx.http
        .post(`${API}/purchases/${code}/access`)
        .send({ t: `${token}x` })
        .expect(404);
      const res = await ctx.http
        .post(`${API}/purchases/${code}/access`)
        .send({ t: token })
        .expect(204);
      const cookie = cookiePair(setCookies(res), 'bl_purchase');
      const detail = (await getPurchase(code, cookie).expect(200)).body as PurchaseDetail;

      const pdf = await ctx.http
        .get(`${API}/purchases/${code}/tickets/${detail.tickets[0]!.code}/pdf`)
        .set('Cookie', cookie)
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');

      const resend = await ctx.http
        .post(`${API}/purchases/${code}/resend`)
        .set('Cookie', cookie)
        .expect(200);
      expect(resend.body).toEqual({ to: 'ana@test.com' });
    });

    it('verifies a QR with only the initials, and refuses a forged one', async () => {
      const { code, cookie } = await paidPurchase([2]);
      const detail = (await getPurchase(code, cookie)).body as PurchaseDetail;
      const payload = detail.tickets[0]!.qr!.split('/verificar/')[1]!;
      const res = await ctx.http.get(`${API}/public/tickets/verify/${payload}`).expect(200);
      expect(res.body as TicketVerification).toMatchObject({
        initials: 'A. P.',
        status: 'CONFIRMED',
        seatNumber: 2,
        lineCode: 'L1',
      });
      expect(JSON.stringify(res.body)).not.toContain('Pérez');
      await ctx.http.get(`${API}/public/tickets/verify/${payload.slice(0, -2)}xx`).expect(404);
    });
  });

  describe('cancellation', () => {
    it('cancels a ticket within the policy and refunds 80 %', async () => {
      const { code, cookie } = await paidPurchase([1, 2]);
      const detail = (await getPurchase(code, cookie)).body as PurchaseDetail;
      const res = await ctx.http
        .post(`${API}/purchases/${code}/cancel`)
        .set('Cookie', cookie)
        .send({ ticketCodes: [detail.tickets[0]!.code] })
        .expect(200);
      expect(res.body as CancelResult).toEqual({ cancelled: 1, refund: '24000.00' });

      const after = (await getPurchase(code, cookie)).body as PurchaseDetail;
      expect(after.status).toBe('PARTIALLY_REFUNDED');
      expect(after.tickets[0]).toMatchObject({ status: 'CANCELLED', refundAmount: '24000.00' });
      expect(after.refunds).toMatchObject([{ amount: '24000.00', status: 'DONE' }]);
      // The seat is free again.
      await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[2], seats: [1] })
        .expect(201);
    });

    it('refuses the buyer after the deadline but lets staff cancel without refund', async () => {
      const { code, cookie } = await paidPurchase([1]);
      await ctx.prisma.companySettings.update({
        where: { id: 1 },
        data: { cancelMinHours: 24 * 30 },
      });
      const detail = (await getPurchase(code, cookie)).body as PurchaseDetail;
      const ticketCodes = [detail.tickets[0]!.code];
      const res = await ctx.http
        .post(`${API}/purchases/${code}/cancel`)
        .set('Cookie', cookie)
        .send({ ticketCodes })
        .expect(409);
      expect(res.body.message).toContain('Ya pasó el plazo');

      const operator = await loginAs(ctx, 'OPERATOR');
      const ok = await ctx.http
        .post(`${API}/purchases/${code}/cancel`)
        .set(operator.auth)
        .send({ ticketCodes })
        .expect(200);
      expect(ok.body).toEqual({ cancelled: 1, refund: '0.00' });
      const purchase = await ctx.prisma.purchase.findUniqueOrThrow({ where: { code } });
      expect(purchase.status).toBe('CANCELLED');
    });

    it('refunds everything when the trip is cancelled', async () => {
      const { code, cookie } = await paidPurchase([1, 2]);
      const admin = await loginAs(ctx, 'ADMIN');
      const sales = await ctx.http.get(`${API}/trips/${tripId}/sales`).set(admin.auth).expect(200);
      expect(sales.body).toEqual({ purchases: 1, tickets: 2, total: '60000.00' });

      await ctx.http
        .post(`${API}/trips/${tripId}/cancel`)
        .set(admin.auth)
        .send({ reason: 'Paro' })
        .expect(201);
      const detail = (await getPurchase(code, cookie)).body as PurchaseDetail;
      expect(detail.status).toBe('REFUNDED');
      expect(detail.refundedTotal).toBe('60000.00');
      expect(ctx.mail.outbox.at(-1)?.text).toContain('Motivo: Paro');
    });

    it('keeps the history of the purchase and of the cancelled trip', async () => {
      const { code } = await paidPurchase([1, 2]);
      const admin = await loginAs(ctx, 'ADMIN');
      await ctx.http
        .post(`${API}/purchases/${code}/refund`)
        .set(admin.auth)
        .send({ amount: '5000', reason: 'Demora' })
        .expect(200);
      await ctx.http
        .post(`${API}/trips/${tripId}/cancel`)
        .set(admin.auth)
        .send({ reason: 'Paro' })
        .expect(201);

      const history = (
        await ctx.http.get(`${API}/purchases/${code}/history`).set(admin.auth).expect(200)
      ).body as AuditLogEntry[];
      expect(history.map((e) => [e.action, e.user?.id ?? null])).toEqual([
        // Paid in Mercado Pago: an automatic process.
        ['PAID', null],
        ['REFUNDED', admin.id],
        // The trip cancellation refunds what was left; the admin cancelled it.
        ['REFUNDED', admin.id],
      ]);
      expect(history[0]!.meta).toMatchObject({ code, total: '60000.00', late: false });
      expect(history[1]!.meta).toMatchObject({ amount: '5000.00', reason: 'Demora' });

      const trip = (
        await ctx.http.get(`${API}/trips/${tripId}/history`).set(admin.auth).expect(200)
      ).body as AuditLogEntry[];
      expect(trip).toHaveLength(1);
      expect(trip[0]).toMatchObject({
        action: 'CANCELLED',
        meta: { lineCode: 'L1', reason: 'Paro', purchases: 1 },
      });

      // A seller of another branch cannot reach the purchase; a customer has no history.
      const seller = await loginAs(ctx, 'SELLER');
      await ctx.http.get(`${API}/purchases/${code}/history`).set(seller.auth).expect(404);
      const customer = await loginAs(ctx, 'CUSTOMER');
      await ctx.http.get(`${API}/purchases/${code}/history`).set(customer.auth).expect(403);
      await ctx.http.get(`${API}/trips/${tripId}/history`).set(customer.auth).expect(403);
    });

    it('lets an admin refund by amount up to what is left', async () => {
      const { code } = await paidPurchase([1]);
      const admin = await loginAs(ctx, 'ADMIN');
      const tooMuch = await ctx.http
        .post(`${API}/purchases/${code}/refund`)
        .set(admin.auth)
        .send({ amount: '30000,01', reason: 'Demora' })
        .expect(400);
      expect(tooMuch.body.message).toContain('Podés reintegrar hasta');
      const ok = await ctx.http
        .post(`${API}/purchases/${code}/refund`)
        .set(admin.auth)
        .send({ amount: '5000', reason: 'Demora de 3 horas' })
        .expect(200);
      expect((ok.body as PurchaseDetail).status).toBe('PARTIALLY_REFUNDED');
      const seller = await loginAs(ctx, 'SELLER');
      await ctx.http
        .post(`${API}/purchases/${code}/refund`)
        .set(seller.auth)
        .send({ amount: '1', reason: 'x' })
        .expect(403);
    });
  });

  describe('box office', () => {
    async function sellerHold(auth: { Authorization: string }, seats: number[]) {
      const res = await ctx.http
        .post(`${API}/trips/${tripId}/holds`)
        .set(auth)
        .send({ fromStopId: stopIds[0], toStopId: stopIds[1], seats, channel: 'BOX_OFFICE' })
        .expect(201);
      const { code } = res.body as HoldResult;
      const detail = (await ctx.http.get(`${API}/purchases/${code}`).set(auth).expect(200))
        .body as PurchaseDetail;
      expect(detail.channel).toBe('BOX_OFFICE');
      // At the box office the email is optional.
      await ctx.http
        .put(`${API}/purchases/${code}/passengers`)
        .set(auth)
        .send({ passengers: detail.tickets.map((t) => ({ ...PASSENGER, ticketCode: t.code })) })
        .expect(200);
      return code;
    }

    it('charges cash with change and card with the operation number', async () => {
      const user = await createUser(ctx.prisma, 'SELLER', { branchId });
      const seller = await login(ctx, user.email);
      const cash = await sellerHold(seller.auth, [1]);

      const short = await ctx.http
        .post(`${API}/purchases/${cash}/box-office-payment`)
        .set(seller.auth)
        .send({ method: 'CASH', amountReceived: '9000' })
        .expect(400);
      expect(short.body.message).toContain('Faltan');

      const paid = await ctx.http
        .post(`${API}/purchases/${cash}/box-office-payment`)
        .set(seller.auth)
        .send({ method: 'CASH', amountReceived: '20000' })
        .expect(200);
      expect(paid.body as PurchaseDetail).toMatchObject({
        status: 'PAID',
        branchName: 'Retiro',
        payment: { provider: 'CASH', state: 'ACCEPTED', change: '10000.00', operationNumber: null },
      });
      const cashHistory = (
        await ctx.http.get(`${API}/purchases/${cash}/history`).set(seller.auth).expect(200)
      ).body as AuditLogEntry[];
      expect(cashHistory).toEqual([
        expect.objectContaining({
          action: 'CASH_PAYMENT',
          user: expect.objectContaining({ id: user.id, role: 'SELLER' }),
          meta: expect.objectContaining({ amountReceived: '20000.00', change: '10000.00' }),
        }),
      ]);

      const card = await sellerHold(seller.auth, [2]);
      const byCard = await ctx.http
        .post(`${API}/purchases/${card}/box-office-payment`)
        .set(seller.auth)
        .send({ method: 'CARD', operationNumber: '000123' })
        .expect(200);
      expect((byCard.body as PurchaseDetail).payment).toMatchObject({
        provider: 'CARD',
        operationNumber: '000123',
      });

      // Online checkout does not apply, and the purchases list shows the branch's sales.
      await ctx.http.post(`${API}/purchases/${cash}/checkout`).set(seller.auth).expect(409);
      const list = await ctx.http.get(`${API}/purchases`).set(seller.auth).expect(200);
      expect((list.body as Paginated<PurchaseListItem>).data.map((p) => p.code).sort()).toEqual(
        [cash, card].sort(),
      );
    });

    it('hides the sale from a seller of another branch', async () => {
      const user = await createUser(ctx.prisma, 'SELLER', { branchId });
      const seller = await login(ctx, user.email);
      const code = await sellerHold(seller.auth, [1]);
      const other = await loginAs(ctx, 'SELLER');
      await ctx.http
        .post(`${API}/purchases/${code}/box-office-payment`)
        .set(other.auth)
        .send({ method: 'CASH', amountReceived: '10000' })
        .expect(404);
      const customer = await loginAs(ctx, 'CUSTOMER');
      await ctx.http
        .post(`${API}/purchases/${code}/box-office-payment`)
        .set(customer.auth)
        .send({ method: 'CASH', amountReceived: '10000' })
        .expect(403);
    });
  });

  describe('my purchases', () => {
    it('links the purchases made with an email once its account confirms it', async () => {
      const { code } = await paidPurchase([1], 'nueva@test.com');
      await ctx.http
        .post(`${API}/auth/register`)
        .send({ fullName: 'Nueva Cliente', email: 'nueva@test.com', password: TEST_PASSWORD })
        .expect(201);
      const before = await login(ctx, 'nueva@test.com');
      const empty = await ctx.http.get(`${API}/me/purchases`).set(before.auth).expect(200);
      expect((empty.body as Paginated<PurchaseListItem>).data).toHaveLength(0);

      await ctx.http
        .post(`${API}/auth/verify-email`)
        .send({ token: lastMailToken(ctx.mail) })
        .expect(204);
      const res = await ctx.http.get(`${API}/me/purchases`).set(before.auth).expect(200);
      expect((res.body as Paginated<PurchaseListItem>).data.map((p) => p.code)).toEqual([code]);
      await ctx.http.get(`${API}/purchases/${code}`).set(before.auth).expect(200);
    });

    it('lets staff buy online with their account and see it in their purchases', async () => {
      const admin = await loginAs(ctx, 'ADMIN');
      const { code, cookie } = await pendingPurchase([3], 'otro@test.com', admin.auth);
      const detail = (await ctx.http.get(`${API}/purchases/${code}`).set(admin.auth).expect(200))
        .body as PurchaseDetail;
      // The account's email wins over the one sent, like for a customer.
      expect(detail).toMatchObject({ channel: 'ONLINE', ownedByAccount: true });
      expect(detail.buyerEmail).not.toBe('otro@test.com');

      await settle(await checkout(code, cookie), 'approve');
      const res = await ctx.http.get(`${API}/me/purchases`).set(admin.auth).expect(200);
      const mine = res.body as Paginated<PurchaseListItem>;
      expect(mine.data.map((p) => p.code)).toEqual([code]);
      expect(mine.data[0]).toMatchObject({ status: 'PAID', channel: 'ONLINE' });
    });
  });
});
