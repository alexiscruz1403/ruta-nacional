import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type CancelResult,
  type CancelTicketsInput,
  type PurchaseDetail,
  type RefundInput,
  cancellationQuote,
  formatArs,
  purchaseStatusAfterRefunds,
  sumMoney,
  toCents,
} from '@boleteria/shared';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { type Actor, isStaff } from '../booking/booking-rules';
import { BookingService } from '../booking/booking.service';
import { SEAT_RELEASED, type SeatEvent } from '../booking/holds';
import { type PurchaseContext, loadPurchaseContext } from '../booking/purchase-context';
import { CompanyService } from '../company/company.service';
import { MailService } from '../mail/mail.service';
import { cancellationMessage, lateRefundMessage, tripCancelledMessage } from '../mail/templates';
import { purchaseLinkToken } from '../tickets/purchase-link';
import { MERCADO_PAGO_CLIENT, type MercadoPagoClient } from './mercado-pago.client';
import { isSimulatedPayment } from './simulated-payment';
import { AuditService } from '../audit/audit.service';

type Tx = Prisma.TransactionClient;

const NO_TICKETS = 'Esta compra no tiene boletos para cancelar.';
/** Failed or stuck refunds are retried by the reconciliation job after this. */
const RETRY_AFTER_MS = 2 * 60 * 1000;

/**
 * Money given back (SPEC RF23, §5.4): ticket cancellations by the policy, cancelled trips (100 %),
 * late payments of a seat that was sold meanwhile, and manual refunds by an admin.
 * Each refund is a row created inside the transaction that changes the tickets; the call to
 * Mercado Pago happens after the commit and is retried by the job when it fails.
 */
@Injectable()
export class RefundsService {
  private readonly logger = new Logger(RefundsService.name);
  private readonly signingSecret: string;
  private readonly webUrl: string;

  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly company: CompanyService,
    private readonly mail: MailService,
    private readonly events: EventEmitter2,
    @Inject(MERCADO_PAGO_CLIENT) private readonly mp: MercadoPagoClient,
    config: ConfigService<Env, true>,
  ) {
    this.signingSecret = config.get('SIGNING_SECRET', { infer: true });
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
  }

  /** POST /purchases/:code/cancel: the buyer within the policy, staff until the bus leaves. */
  async cancelTickets(
    code: string,
    input: CancelTicketsInput,
    actor: Actor,
  ): Promise<CancelResult> {
    const { purchase } = await this.booking.load(code, actor, 'read');
    if (purchase.status !== 'PAID' && purchase.status !== 'PARTIALLY_REFUNDED') {
      throw new ConflictException(NO_TICKETS);
    }
    const ctx = await this.context(purchase.id);
    const selected = input.ticketCodes.map((c) => ctx.purchase.tickets.find((t) => t.code === c));
    if (selected.some((t) => t?.status !== 'CONFIRMED')) {
      const message = 'Elegí boletos confirmados de esta compra.';
      throw new BadRequestException({ message, details: [{ path: ['ticketCodes'], message }] });
    }
    const tickets = selected as NonNullable<(typeof selected)[number]>[];
    if (ctx.trip.status !== 'SCHEDULED') {
      throw new ConflictException('El viaje ya no está programado: no se pueden cancelar boletos.');
    }

    const policy = await this.company.cancellationPolicy();
    const quote = cancellationQuote({
      boardingAt: ctx.boardingAt,
      policy,
      prices: tickets.map((t) => t.price.toFixed(2)),
    });
    if (quote.departed) {
      throw new ConflictException('El micro ya salió de la parada: no se puede cancelar.');
    }
    if (!quote.withinPolicy && !isStaff(actor)) {
      throw new ConflictException(
        `Ya pasó el plazo para cancelar: se puede hasta ${policy.cancelMinHours} horas antes de la salida.`,
      );
    }

    const refundId = await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, purchase.id);
      for (const [i, t] of tickets.entries()) {
        const { count } = await tx.ticket.updateMany({
          where: { id: t.id, status: 'CONFIRMED' },
          data: { status: 'CANCELLED', cancelledAt: new Date(), refundAmount: quote.refunds[i] },
        });
        if (count === 0) throw new ConflictException('Ese boleto ya estaba cancelado.');
      }
      const refund =
        toCents(quote.total) > 0
          ? await this.createRefund(
              tx,
              purchase.id,
              quote.total,
              cancelReason(tickets.length),
              actor.user?.id,
            )
          : null;
      await this.updateStatus(tx, purchase.id);
      await this.audit.record(
        {
          action: 'TICKETS_CANCELLED',
          entity: 'purchases',
          entityId: purchase.id,
          meta: {
            code: purchase.code,
            tickets: tickets.map((t) => t.code),
            seats: tickets.map((t) => t.seatNumber),
            refund: quote.total,
            withinPolicy: quote.withinPolicy,
          },
        },
        tx,
      );
      return refund?.id ?? null;
    });

    if (refundId) await this.execute(refundId);
    this.release(
      ctx,
      tickets.map((t) => t.seatNumber),
    );
    if (ctx.purchase.buyerEmail) {
      await this.mail.send(
        cancellationMessage({
          to: ctx.purchase.buyerEmail,
          trip: ctx.summary,
          seats: tickets.map((t) => t.seatNumber),
          refund: quote.total,
          purchaseUrl: this.purchaseUrl(ctx.purchase.code),
        }),
      );
    }
    return { cancelled: tickets.length, refund: quote.total };
  }

  /** POST /purchases/:code/refund (admins): any amount up to what is left of the payment. */
  async manualRefund(code: string, input: RefundInput, actor: Actor): Promise<PurchaseDetail> {
    const loaded = await this.booking.load(code, actor, 'read');
    const { purchase } = loaded;
    if (purchase.status !== 'PAID' && purchase.status !== 'PARTIALLY_REFUNDED') {
      throw new ConflictException('Solo se puede reintegrar una compra pagada.');
    }
    const refundId = await this.prisma.$transaction(async (tx) => {
      await lockPurchase(tx, purchase.id);
      const payment = await approvedPayment(tx, purchase.id);
      const refunded = await refundedTotal(tx, purchase.id);
      const left = toCents(payment.amount.toFixed(2)) - toCents(refunded);
      if (toCents(input.amount) > left) {
        const message = `Podés reintegrar hasta ${formatArs((left / 100).toFixed(2))}.`;
        throw new BadRequestException({ message, details: [{ path: ['amount'], message }] });
      }
      const refund = await this.createRefund(
        tx,
        purchase.id,
        input.amount,
        input.reason,
        actor.user?.id,
      );
      await this.updateStatus(tx, purchase.id);
      return refund.id;
    });
    await this.execute(refundId);
    return this.booking.get(code, actor);
  }

  /**
   * A cancelled trip gives every buyer their money back (100 %) and frees the seats. Returns how
   * many purchases were refunded and the total.
   */
  async refundCancelledTrip(
    tripId: string,
    reason: string,
  ): Promise<{ purchases: number; total: string }> {
    const purchases = await this.prisma.purchase.findMany({
      where: {
        status: { in: ['PAID', 'PARTIALLY_REFUNDED'] },
        tickets: { some: { tripId, status: 'CONFIRMED' } },
      },
      select: { id: true },
    });
    const totals: string[] = [];
    for (const { id } of purchases) {
      const ctx = await this.context(id);
      const tickets = ctx.purchase.tickets.filter((t) => t.status === 'CONFIRMED');
      const amount = sumMoney(tickets.map((t) => t.price.toFixed(2)));
      const refundId = await this.prisma.$transaction(async (tx) => {
        await lockPurchase(tx, id);
        await tx.ticket.updateMany({
          where: { purchaseId: id, status: 'CONFIRMED' },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
        for (const t of tickets) {
          await tx.ticket.update({ where: { id: t.id }, data: { refundAmount: t.price } });
        }
        const hasPayment = await tx.payment.findFirst({
          where: { purchaseId: id, status: { in: ['APPROVED', 'REFUNDED'] } },
          select: { id: true },
        });
        const refund =
          hasPayment && toCents(amount) > 0
            ? await this.createRefund(
                tx,
                id,
                amount,
                `Viaje cancelado: ${reason}`.slice(0, 300),
                null,
              )
            : null;
        await this.updateStatus(tx, id);
        return refund?.id ?? null;
      });
      if (refundId) await this.execute(refundId);
      totals.push(refundId ? amount : '0.00');
      if (ctx.purchase.buyerEmail) {
        await this.mail.send(
          tripCancelledMessage({
            to: ctx.purchase.buyerEmail,
            trip: ctx.summary,
            reason,
            refund: refundId ? amount : '0.00',
            purchaseUrl: this.purchaseUrl(ctx.purchase.code),
          }),
        );
      }
    }
    return { purchases: purchases.length, total: sumMoney(totals) };
  }

  /**
   * Late payment whose seats were sold meanwhile (SPEC §5.4): everything is given back and the
   * purchase ends REFUNDED. Runs once: the purchase stops being EXPIRED or CANCELLED.
   */
  async refundLatePayment(purchaseId: string): Promise<void> {
    const refund = await this.prisma.$transaction(async (tx) => {
      const status = await lockPurchase(tx, purchaseId);
      if (status !== 'EXPIRED' && status !== 'CANCELLED') return null;
      const payment = await approvedPayment(tx, purchaseId);
      const created = await this.createRefund(
        tx,
        purchaseId,
        payment.amount.toFixed(2),
        'Pago recibido después del vencimiento de la reserva, con los asientos ya vendidos',
        null,
      );
      await tx.purchase.update({ where: { id: purchaseId }, data: { status: 'REFUNDED' } });
      return created;
    });
    if (!refund) return;
    await this.execute(refund.id);
    const ctx = await this.context(purchaseId);
    this.logger.warn(`Late payment of ${ctx.purchase.code} refunded: its seats were sold`);
    if (ctx.purchase.buyerEmail) {
      await this.mail.send(
        lateRefundMessage({
          to: ctx.purchase.buyerEmail,
          trip: ctx.summary,
          amount: refund.amount.toFixed(2),
          searchUrl: this.webUrl,
        }),
      );
    }
  }

  /** Refunds whose call to Mercado Pago failed or never finished (reconciliation job). */
  async retryPending(): Promise<number> {
    const stuck = await this.prisma.refund.findMany({
      where: {
        OR: [
          { status: 'FAILED' },
          { status: 'PENDING', createdAt: { lt: new Date(Date.now() - RETRY_AFTER_MS) } },
        ],
      },
      select: { id: true },
      take: 50,
    });
    for (const r of stuck) await this.execute(r.id);
    return stuck.length;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private async createRefund(
    tx: Tx,
    purchaseId: string,
    amount: string,
    reason: string,
    requestedById: string | null | undefined,
  ) {
    const payment = await approvedPayment(tx, purchaseId);
    const refund = await tx.refund.create({
      data: {
        purchaseId,
        paymentId: payment.id,
        amount,
        reason,
        requestedById: requestedById ?? null,
        // Cash and card are given back at the branch: nothing to call.
        status: payment.provider === 'MERCADO_PAGO' ? 'PENDING' : 'DONE',
      },
    });
    const { code } = await tx.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      select: { code: true },
    });
    // Every refund path goes through here: manual, cancellation, cancelled trip, late payment.
    await this.audit.record(
      {
        action: 'REFUNDED',
        entity: 'purchases',
        entityId: purchaseId,
        meta: { code, amount, reason, provider: payment.provider },
      },
      tx,
    );
    return refund;
  }

  /**
   * Calls Mercado Pago for a pending refund. The refund id is the idempotency key, so a retry
   * never refunds twice. A failure leaves it FAILED for the job.
   */
  private async execute(refundId: string): Promise<void> {
    const refund = await this.prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: { payment: true, purchase: { select: { mpOrderId: true, code: true } } },
    });
    if (refund.status !== 'DONE' && refund.payment.provider === 'MERCADO_PAGO') {
      const orderId = orderIdOf(refund.payment.raw) ?? refund.purchase.mpOrderId;
      try {
        if (isSimulatedPayment(refund.payment.raw)) {
          await this.prisma.refund.update({
            where: { id: refund.id },
            data: { status: 'DONE', providerRef: `SIM-R-${refund.id}` },
          });
        } else {
          if (!orderId) throw new Error('payment without order id');
          const result = await this.mp.refund(
            orderId,
            refund.payment.providerRef,
            refund.amount.toFixed(2),
            refund.id,
          );
          await this.prisma.refund.update({
            where: { id: refund.id },
            data: { status: 'DONE', providerRef: result.refundId },
          });
        }
      } catch (error) {
        this.logger.error(
          `Refund ${refund.id} of ${refund.purchase.code} failed: ${(error as Error).message}`,
        );
        await this.prisma.refund.update({ where: { id: refund.id }, data: { status: 'FAILED' } });
        return;
      }
    }
    // A payment given back in full reads "refunded".
    const given = await refundedTotal(this.prisma, refund.purchaseId, refund.paymentId);
    if (toCents(given) >= toCents(refund.payment.amount.toFixed(2))) {
      await this.prisma.payment.update({
        where: { id: refund.paymentId },
        data: { status: 'REFUNDED' },
      });
    }
  }

  private async updateStatus(tx: Tx, purchaseId: string): Promise<void> {
    const [active, payment, refunded] = await Promise.all([
      tx.ticket.count({ where: { purchaseId, status: 'CONFIRMED' } }),
      tx.payment.findFirst({
        where: { purchaseId, status: { in: ['APPROVED', 'REFUNDED'] } },
        select: { amount: true },
      }),
      refundedTotal(tx, purchaseId),
    ]);
    const status = purchaseStatusAfterRefunds({
      activeTickets: active,
      paid: payment?.amount.toFixed(2) ?? '0.00',
      refunded,
    });
    await tx.purchase.update({ where: { id: purchaseId }, data: { status } });
  }

  private async context(purchaseId: string): Promise<PurchaseContext> {
    const ctx = await loadPurchaseContext(this.prisma, { id: purchaseId });
    if (!ctx) throw new ConflictException(NO_TICKETS);
    return ctx;
  }

  private release(ctx: PurchaseContext, seats: number[]): void {
    const event: SeatEvent = {
      tripId: ctx.trip.id,
      seats,
      segment: [ctx.from.stopOrder, ctx.to.stopOrder],
    };
    this.events.emit(SEAT_RELEASED, event);
  }

  private purchaseUrl(code: string): string {
    return `${this.webUrl}/compra/${code}?t=${purchaseLinkToken(this.signingSecret, code)}`;
  }
}

const cancelReason = (n: number) =>
  n === 1 ? 'Cancelación de 1 boleto' : `Cancelación de ${n} boletos`;

/** Serializes everything that changes a purchase's money (payments, refunds, cancellations). */
export async function lockPurchase(tx: Tx, purchaseId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM purchases WHERE id = ${purchaseId}::uuid FOR UPDATE`;
  return rows[0]?.status ?? null;
}

async function approvedPayment(tx: Tx, purchaseId: string) {
  const payment = await tx.payment.findFirst({
    where: { purchaseId, status: { in: ['APPROVED', 'REFUNDED'] } },
    orderBy: { createdAt: 'desc' },
  });
  if (!payment) throw new ConflictException('La compra no tiene un pago aceptado para reintegrar.');
  return payment;
}

async function refundedTotal(
  db: Tx | PrismaService,
  purchaseId: string,
  paymentId?: string,
): Promise<string> {
  const rows = await db.refund.findMany({
    where: { purchaseId, ...(paymentId ? { paymentId } : {}) },
    select: { amount: true },
  });
  return sumMoney(rows.map((r) => r.amount.toFixed(2)));
}

function orderIdOf(raw: unknown): string | null {
  const id = (raw as { id?: unknown } | null)?.id;
  return typeof id === 'string' ? id : null;
}
