import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type BoxOfficePaymentInput,
  type CheckoutResult,
  type PurchaseDetail,
  type SimulatedOrder,
  changeDue,
  formatArs,
  toCents,
} from '@boleteria/shared';
import { isExclusionViolation } from '../../common/prisma/errors';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type Actor } from '../booking/booking-rules';
import { BookingService } from '../booking/booking.service';
import { type SeatEvent } from '../booking/holds';
import { loadPurchaseContext } from '../booking/purchase-context';
import { PURCHASE_PAID, type PurchasePaidEvent, SEAT_SOLD } from './events';
import {
  MERCADO_PAGO_CLIENT,
  type MercadoPagoClient,
  type MpOrder,
  SimulatedMercadoPagoClient,
  paymentStatusOf,
} from './mercado-pago.client';
import { RefundsService, lockPurchase } from './refunds.service';
import { SIMULATED_PAYMENT } from './simulated-payment';
import { isValidWebhookSignature } from './webhook-signature';
import { AuditService } from '../audit/audit.service';

type Tx = Prisma.TransactionClient;

const HOLD_EXPIRED = 'Tu reserva venció. Elegí los asientos de nuevo.';
const INCOMPLETE = 'Completá el email y los datos de cada pasajero antes de pagar.';

/** A purchase that may still receive a payment: waiting, or expired/abandoned (late payment). */
const PAYABLE = ['PENDING_PAYMENT', 'EXPIRED', 'CANCELLED'];

/** Expired purchases are still checked against Mercado Pago for this long (late payments). */
const LATE_WINDOW_MS = 3 * 60 * 60 * 1000;

export type ConfirmOutcome = 'confirmed' | 'already' | 'unavailable';

export interface WebhookRequest {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
  type: string | undefined;
}

/**
 * Payments (SPEC §6.4): Mercado Pago orders, the signed webhook, reconciliation against the
 * order (the source of truth, never the webhook body) and box office payments. Every path ends
 * in `confirm`, which is idempotent: a purchase is confirmed once, whatever arrives twice.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly webUrl: string;
  private readonly webhookSecret: string | undefined;

  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly refunds: RefundsService,
    private readonly events: EventEmitter2,
    @Inject(MERCADO_PAGO_CLIENT) private readonly mp: MercadoPagoClient,
    config: ConfigService<Env, true>,
  ) {
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
    this.webhookSecret = config.get('MP_WEBHOOK_SECRET', { infer: true });
  }

  get mode(): MercadoPagoClient['mode'] {
    return this.mp.mode;
  }

  // ─── Online ───────────────────────────────────────────────────────────────

  /**
   * POST /purchases/:code/checkout: creates the Mercado Pago order (one item per ticket) and
   * returns where to send the buyer. The idempotency key depends on the tickets and the total,
   * so a double click gets the same order and a change of seats a new one.
   */
  async checkout(code: string, actor: Actor): Promise<CheckoutResult> {
    const loaded = await this.booking.load(code, actor, 'write');
    const { purchase } = loaded;
    if (purchase.channel === 'BOX_OFFICE') {
      throw new ConflictException('Esta venta se cobra en la ventanilla.');
    }
    if (purchase.status !== 'PENDING_PAYMENT') throw new ConflictException(HOLD_EXPIRED);
    const held = purchase.tickets.filter((t) => t.status === 'HELD');
    if (!purchase.buyerEmail || held.some((t) => !t.passengerFirstName)) {
      throw new BadRequestException(INCOMPLETE);
    }

    const ctx = (await loadPurchaseContext(this.prisma, { id: purchase.id }))!;
    // Same seats and total reuse the open order; a rejected attempt needs a new one (the same key
    // would give back the failed order).
    const failed = purchase.payments.filter(
      (p) => p.status === 'REJECTED' || p.status === 'CANCELLED',
    ).length;
    const key = createHash('sha256')
      .update(
        `${purchase.id}|${held.map((t) => t.code).join(',')}|${purchase.total.toFixed(2)}|${failed}`,
      )
      .digest('hex');
    const back = (result: string) => `${this.webUrl}/compra/${code}?pago=${result}`;
    const order = await this.mp.createOrder({
      idempotencyKey: key,
      externalReference: code,
      totalAmount: purchase.total.toFixed(2),
      payerEmail: purchase.buyerEmail,
      description: `Compra ${code}: ${ctx.summary.lineCode} ${ctx.summary.origin} a ${ctx.summary.destination}`,
      items: held.map((t) => ({
        title: `Boleto ${ctx.summary.lineCode} ${ctx.summary.origin} a ${ctx.summary.destination}, asiento ${t.seatNumber}`,
        unitPrice: t.price.toFixed(2),
        externalCode: t.code,
      })),
      successUrl: back('aprobado'),
      failureUrl: back('rechazado'),
      pendingUrl: back('pendiente'),
    });
    if (!order.checkoutUrl)
      throw new ConflictException('Mercado Pago no devolvió el enlace de pago.');

    const previous = purchase.mpOrderId;
    if (previous !== order.id) {
      await this.prisma.purchase.update({
        where: { id: purchase.id },
        data: { mpOrderId: order.id },
      });
      // An order for other seats must not be paid anymore.
      if (previous) await this.cancelOrder(previous);
    }
    return { checkoutUrl: order.checkoutUrl };
  }

  /** POST /payments/webhooks/mercadopago: signature checked, then the order is reconciled. */
  async handleWebhook(req: WebhookRequest): Promise<void> {
    if (!this.webhookSecret) {
      this.logger.warn('Webhook refused: MP_WEBHOOK_SECRET is not set');
      throw new UnauthorizedException('Firma inválida.');
    }
    const valid = isValidWebhookSignature({
      signature: req.signature,
      requestId: req.requestId,
      dataId: req.dataId,
      secret: this.webhookSecret,
    });
    if (!valid) throw new UnauthorizedException('Firma inválida.');
    if (req.type !== 'order' || !req.dataId) return;
    await this.reconcile(req.dataId);
  }

  /**
   * Reads the order from Mercado Pago and applies it: payments are upserted by their id
   * (idempotent) and an approved one confirms the purchase. Called by the webhook, the return
   * page, the simulator and the reconciliation job.
   */
  async reconcile(orderId: string): Promise<ConfirmOutcome | 'pending' | 'ignored'> {
    const order = await this.mp.getOrder(orderId);
    const purchase =
      (await this.prisma.purchase.findFirst({ where: { mpOrderId: order.id } })) ??
      (order.externalReference
        ? await this.prisma.purchase.findUnique({ where: { code: order.externalReference } })
        : null);
    if (!purchase) {
      this.logger.warn(`Order ${order.id} does not match any purchase`);
      return 'ignored';
    }

    for (const p of order.payments) {
      const data = { status: paymentStatusOf(p.status), raw: rawOf(order) };
      await this.prisma.payment.upsert({
        where: { providerRef: p.id },
        create: {
          purchaseId: purchase.id,
          provider: 'MERCADO_PAGO',
          providerRef: p.id,
          amount: p.amount,
          ...data,
        },
        // A refunded payment keeps its status: the refund rows tell what was given back.
        update: { raw: data.raw, ...(data.status === 'REFUNDED' ? {} : { status: data.status }) },
      });
    }

    const approved = order.payments.find((p) => p.status === 'processed');
    if (!approved) {
      if (
        purchase.status !== 'PENDING_PAYMENT' &&
        ['created', 'action_required'].includes(order.status)
      ) {
        await this.cancelOrder(order.id);
      }
      return 'pending';
    }
    if (toCents(approved.amount) !== toCents(purchase.total.toFixed(2))) {
      this.logger.error(
        `Order ${order.id} paid ${approved.amount} but ${purchase.code} totals ${purchase.total.toFixed(2)}: left for a manual refund`,
      );
      return 'ignored';
    }
    const outcome = await this.confirm(purchase.id);
    if (outcome === 'unavailable') await this.refunds.refundLatePayment(purchase.id);
    return outcome;
  }

  /** POST /purchases/:code/payment-sync: the return page asks instead of waiting for the job. */
  async sync(code: string, actor: Actor): Promise<PurchaseDetail> {
    const loaded = await this.booking.load(code, actor, 'read');
    const { purchase } = loaded;
    if (purchase.mpOrderId && PAYABLE.includes(purchase.status) && this.mp.mode !== 'disabled') {
      try {
        await this.reconcile(purchase.mpOrderId);
      } catch (error) {
        this.logger.warn(`Sync of ${code} failed: ${(error as Error).message}`);
      }
    }
    return this.booking.get(code, actor);
  }

  /** Purchases whose webhook may have been lost, and late payments (reconciliation job). */
  async reconcileOpen(): Promise<number> {
    if (this.mp.mode === 'disabled') return 0;
    const since = new Date(Date.now() - LATE_WINDOW_MS);
    const rows = await this.prisma.purchase.findMany({
      where: {
        mpOrderId: { not: null },
        OR: [
          { status: 'PENDING_PAYMENT' },
          { status: { in: ['EXPIRED', 'CANCELLED'] }, updatedAt: { gt: since } },
        ],
        payments: { none: { status: { in: ['APPROVED', 'REFUNDED'] } } },
      },
      select: { mpOrderId: true },
      take: 50,
    });
    for (const r of rows) {
      try {
        await this.reconcile(r.mpOrderId!);
      } catch (error) {
        this.logger.warn(`Reconcile of ${r.mpOrderId} failed: ${(error as Error).message}`);
      }
    }
    return rows.length;
  }

  // ─── Box office ───────────────────────────────────────────────────────────

  /** POST /purchases/:code/box-office-payment: cash with change or card (SPEC RF22). */
  async boxOffice(
    code: string,
    input: BoxOfficePaymentInput,
    actor: Actor,
  ): Promise<PurchaseDetail> {
    const loaded = await this.booking.load(code, actor, 'write');
    const { purchase } = loaded;
    if (purchase.channel !== 'BOX_OFFICE') {
      throw new ConflictException('Esta compra se paga online, no en la ventanilla.');
    }
    if (purchase.status !== 'PENDING_PAYMENT') throw new ConflictException(HOLD_EXPIRED);
    const held = purchase.tickets.filter((t) => t.status === 'HELD');
    if (held.some((t) => !t.passengerFirstName)) {
      throw new BadRequestException('Cargá los datos de cada pasajero antes de cobrar.');
    }

    const total = purchase.total.toFixed(2);
    if (input.method === 'CASH' && changeDue(total, input.amountReceived) === null) {
      const missing = ((toCents(total) - toCents(input.amountReceived)) / 100).toFixed(2);
      const message = `Faltan ${formatArs(missing)} para cubrir el total.`;
      throw new BadRequestException({ message, details: [{ path: ['amountReceived'], message }] });
    }

    const outcome = await this.confirm(purchase.id, async (tx) => {
      await tx.payment.create({
        data: {
          purchaseId: purchase.id,
          provider: input.method,
          providerRef:
            input.method === 'CASH'
              ? `CASH-${randomUUID()}`
              : `CARD-${code}-${input.operationNumber}`,
          status: 'APPROVED',
          amount: total,
          amountReceived: input.method === 'CASH' ? input.amountReceived : null,
          recordedById: actor.user?.id ?? null,
        },
      });
      await this.audit.record(
        {
          action: input.method === 'CASH' ? 'CASH_PAYMENT' : 'CARD_PAYMENT',
          entity: 'purchases',
          entityId: purchase.id,
          meta: {
            code,
            total,
            tickets: held.length,
            ...(input.method === 'CASH'
              ? {
                  amountReceived: input.amountReceived,
                  change: changeDue(total, input.amountReceived),
                }
              : { operationNumber: input.operationNumber }),
          },
        },
        tx,
      );
    });
    if (outcome !== 'confirmed') throw new ConflictException(HOLD_EXPIRED);
    return this.booking.get(code, actor);
  }

  /** Online payment of a simulated buyer of the demo: approved here, without Mercado Pago. */
  async confirmSimulated(purchaseId: string): Promise<ConfirmOutcome> {
    return this.confirm(purchaseId, async (tx) => {
      const { code, total } = await tx.purchase.findUniqueOrThrow({
        where: { id: purchaseId },
        select: { code: true, total: true },
      });
      await tx.payment.create({
        data: {
          purchaseId,
          provider: 'MERCADO_PAGO',
          providerRef: `SIM-${purchaseId}`,
          status: 'APPROVED',
          amount: total,
          raw: SIMULATED_PAYMENT,
        },
      });
      await this.audit.record(
        {
          action: 'PAID',
          entity: 'purchases',
          entityId: purchaseId,
          meta: { code, total: total.toFixed(2), late: false },
        },
        tx,
      );
    });
  }

  // ─── Simulator ────────────────────────────────────────────────────────────

  simulatedOrder(orderId: string): Promise<SimulatedOrder> {
    const sim = this.simulator();
    const order = sim.find(orderId);
    if (!order) throw new NotFoundException('No encontramos ese pago de prueba.');
    return this.toSimulated(order);
  }

  /** The buyer approves or rejects on the local page; then the same path as a webhook runs. */
  async settleSimulated(orderId: string, outcome: 'approve' | 'reject'): Promise<SimulatedOrder> {
    const sim = this.simulator();
    if (!sim.find(orderId)) throw new NotFoundException('No encontramos ese pago de prueba.');
    sim.settle(orderId, outcome);
    await this.reconcile(orderId);
    return this.toSimulated(sim.find(orderId)!);
  }

  private simulator(): SimulatedMercadoPagoClient {
    if (!(this.mp instanceof SimulatedMercadoPagoClient)) {
      throw new ForbiddenException(
        'El simulador de pagos solo funciona sin credenciales de Mercado Pago.',
      );
    }
    return this.mp;
  }

  private async toSimulated(order: MpOrder): Promise<SimulatedOrder> {
    const purchase = await this.prisma.purchase.findUnique({
      where: { code: order.externalReference ?? '' },
      select: { code: true, total: true },
    });
    if (!purchase) throw new NotFoundException('No encontramos ese pago de prueba.');
    return {
      orderId: order.id,
      purchaseCode: purchase.code,
      total: purchase.total.toFixed(2),
      status: order.status as SimulatedOrder['status'],
    };
  }

  // ─── Confirmation ─────────────────────────────────────────────────────────

  /**
   * Confirms a paid purchase: tickets → CONFIRMED and the purchase → PAID, with the purchase
   * row locked so two notifications never confirm twice. A late payment (purchase EXPIRED or
   * CANCELLED) revives its tickets; if the EXCLUDE constraint refuses because a seat was sold
   * meanwhile, or the trip no longer runs, the outcome is `unavailable` and nothing changes.
   */
  async confirm(purchaseId: string, record?: (tx: Tx) => Promise<void>): Promise<ConfirmOutcome> {
    let sold: SeatEvent | null = null;
    try {
      const outcome = await this.prisma.$transaction(async (tx) => {
        const status = await lockPurchase(tx, purchaseId);
        if (!status || !PAYABLE.includes(status)) return 'already' as const;
        const tickets = await tx.ticket.findMany({
          where: { purchaseId, status: { in: ['HELD', 'EXPIRED'] } },
          include: { trip: { select: { status: true, departureAt: true } } },
        });
        const first = tickets[0];
        if (!first || first.trip.status !== 'SCHEDULED') return 'unavailable' as const;
        // A late payment cannot revive seats of a bus that already left.
        if (status !== 'PENDING_PAYMENT' && first.trip.departureAt <= new Date()) {
          return 'unavailable' as const;
        }
        if (record) {
          await record(tx);
        } else {
          // Online payment, confirmed by Mercado Pago (webhook, reconciliation or simulator).
          const { code, total } = await tx.purchase.findUniqueOrThrow({
            where: { id: purchaseId },
            select: { code: true, total: true },
          });
          await this.audit.record(
            {
              action: 'PAID',
              entity: 'purchases',
              entityId: purchaseId,
              meta: { code, total: total.toFixed(2), late: status !== 'PENDING_PAYMENT' },
            },
            tx,
          );
        }
        await tx.ticket.updateMany({
          where: { purchaseId, status: { in: ['HELD', 'EXPIRED'] } },
          data: { status: 'CONFIRMED', holdExpiresAt: null },
        });
        await tx.purchase.update({
          where: { id: purchaseId },
          data: { status: 'PAID', paidAt: new Date() },
        });
        sold = {
          tripId: first.tripId,
          seats: tickets.map((t) => t.seatNumber),
          segment: [first.fromOrder, first.toOrder],
        };
        return 'confirmed' as const;
      });
      if (outcome === 'confirmed') {
        const event: PurchasePaidEvent = { purchaseId };
        if (sold) this.events.emit(SEAT_SOLD, sold);
        // Ticket issue (QR, PDF, email) runs in the listener, awaited so the answer already
        // carries the QR; the listener catches its own errors and never undoes the payment.
        await this.events.emitAsync(PURCHASE_PAID, event);
      }
      return outcome;
    } catch (error) {
      if (isExclusionViolation(error)) return 'unavailable';
      throw error;
    }
  }

  private async cancelOrder(orderId: string): Promise<void> {
    try {
      await this.mp.cancelOrder(orderId, `cancel-${orderId}`);
    } catch (error) {
      this.logger.warn(`Could not cancel order ${orderId}: ${(error as Error).message}`);
    }
  }
}

/** Only what is worth keeping of the order (no card data, SPEC §5.2). */
function rawOf(order: MpOrder): Prisma.InputJsonValue {
  return {
    id: order.id,
    status: order.status,
    payments: order.payments.map((p) => ({ id: p.id, status: p.status, amount: p.amount })),
    refunds: order.refunds.map((r) => ({ id: r.id, status: r.status, amount: r.amount })),
  };
}
