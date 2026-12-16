import { randomBytes } from 'node:crypto';
import { Logger, ServiceUnavailableException } from '@nestjs/common';

/**
 * Mercado Pago Checkout Pro through the Orders API (SPEC §6.4, checked against the official
 * reference in Dec. 2026). Only what the integration needs is modelled; `raw` keeps the answer.
 */

export interface MpOrderItem {
  title: string;
  unitPrice: string;
  externalCode: string;
}

export interface CreateOrderInput {
  /** Same key, same order: a double click does not create two. */
  idempotencyKey: string;
  /** The purchase code. */
  externalReference: string;
  totalAmount: string;
  payerEmail: string;
  description: string;
  items: MpOrderItem[];
  /** Return pages of the web (`config.online`). */
  successUrl: string;
  failureUrl: string;
  pendingUrl: string;
}

export type MpPaymentStatus =
  | 'created'
  | 'processed'
  | 'action_required'
  | 'processing'
  | 'canceled'
  | 'failed'
  | 'charged_back'
  | 'refunded'
  | (string & {});

export interface MpOrder {
  id: string;
  /** created, processed, action_required, processing, failed, refunded, canceled, expired… */
  status: string;
  externalReference: string | null;
  checkoutUrl: string | null;
  payments: { id: string; status: MpPaymentStatus; amount: string }[];
  refunds: { id: string; amount: string; status: string }[];
  raw: unknown;
}

export interface MpRefundResult {
  /** Id of the refund created by this call. */
  refundId: string;
  status: string;
}

export interface MercadoPagoClient {
  /** `simulator` runs the local payment page instead of Mercado Pago. */
  readonly mode: 'live' | 'simulator' | 'disabled';
  createOrder(input: CreateOrderInput): Promise<MpOrder>;
  getOrder(orderId: string): Promise<MpOrder>;
  /** Partial refund of one payment of the order. */
  refund(
    orderId: string,
    paymentId: string,
    amount: string,
    idempotencyKey: string,
  ): Promise<MpRefundResult>;
  /** Only orders still waiting for the payment can be cancelled; false otherwise. */
  cancelOrder(orderId: string, idempotencyKey: string): Promise<boolean>;
}

export const MERCADO_PAGO_CLIENT = Symbol('MERCADO_PAGO_CLIENT');

export class MercadoPagoError extends Error {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {
    super(`Mercado Pago answered ${status}`);
    this.name = 'MercadoPagoError';
  }
}

const UNAVAILABLE = 'El pago online no está disponible en este momento. Probá más tarde.';

// ─── Live ─────────────────────────────────────────────────────────────────────

interface RawOrder {
  id: string;
  status: string;
  external_reference?: string;
  checkout_url?: string;
  transactions?: {
    payments?: { id: string; status: string; amount?: string; paid_amount?: string }[];
    refunds?: { id: string; amount: string; status: string; transaction_id?: string }[];
  };
}

function toOrder(raw: RawOrder): MpOrder {
  return {
    id: raw.id,
    status: raw.status,
    externalReference: raw.external_reference ?? null,
    checkoutUrl: raw.checkout_url ?? null,
    payments: (raw.transactions?.payments ?? []).map((p) => ({
      id: p.id,
      status: p.status,
      amount: p.paid_amount ?? p.amount ?? '0',
    })),
    refunds: (raw.transactions?.refunds ?? []).map((r) => ({
      id: r.id,
      amount: r.amount,
      status: r.status,
    })),
    raw,
  };
}

export class HttpMercadoPagoClient implements MercadoPagoClient {
  readonly mode = 'live' as const;
  private readonly baseUrl = 'https://api.mercadopago.com';

  constructor(private readonly accessToken: string) {}

  async createOrder(input: CreateOrderInput): Promise<MpOrder> {
    const body = {
      type: 'online',
      processing_mode: 'manual',
      capture_mode: 'automatic_async',
      external_reference: input.externalReference,
      total_amount: input.totalAmount,
      description: input.description,
      payer: { email: input.payerEmail },
      items: input.items.map((i) => ({
        title: i.title,
        quantity: 1,
        unit_price: i.unitPrice,
        external_code: i.externalCode,
      })),
      config: {
        online: {
          success_url: input.successUrl,
          failure_url: input.failureUrl,
          pending_url: input.pendingUrl,
          auto_return: 'approved',
        },
      },
    };
    return toOrder(await this.call<RawOrder>('POST', '/v1/orders', body, input.idempotencyKey));
  }

  async getOrder(orderId: string): Promise<MpOrder> {
    return toOrder(await this.call<RawOrder>('GET', `/v1/orders/${encodeURIComponent(orderId)}`));
  }

  async refund(
    orderId: string,
    paymentId: string,
    amount: string,
    idempotencyKey: string,
  ): Promise<MpRefundResult> {
    const before = new Set((await this.getOrder(orderId)).refunds.map((r) => r.id));
    const raw = await this.call<RawOrder>(
      'POST',
      `/v1/orders/${encodeURIComponent(orderId)}/refund`,
      { transactions: [{ id: paymentId, amount }] },
      idempotencyKey,
    );
    const order = toOrder(raw);
    const created = order.refunds.find((r) => !before.has(r.id)) ?? order.refunds.at(-1);
    if (!created) throw new MercadoPagoError(502, raw);
    return { refundId: created.id, status: created.status };
  }

  async cancelOrder(orderId: string, idempotencyKey: string): Promise<boolean> {
    try {
      await this.call(
        'POST',
        `/v1/orders/${encodeURIComponent(orderId)}/cancel`,
        undefined,
        idempotencyKey,
      );
      return true;
    } catch (error) {
      // 409: already paid, cancelled or expired.
      if (error instanceof MercadoPagoError && error.status === 409) return false;
      throw error;
    }
  }

  private async call<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.accessToken}`,
      Accept: 'application/json',
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['X-Idempotency-Key'] = idempotencyKey;
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    const json: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) throw new MercadoPagoError(res.status, json);
    return json as T;
  }
}

// ─── Simulator ────────────────────────────────────────────────────────────────

interface SimOrder {
  id: string;
  status: string;
  externalReference: string;
  totalAmount: string;
  idempotencyKey: string;
  payments: { id: string; status: string; amount: string }[];
  refunds: { id: string; amount: string; status: string; key: string }[];
}

/**
 * Stand-in for Mercado Pago without credentials (development and tests). Orders live in
 * memory; the local "Pago de prueba" page approves or rejects them, and the same reconciliation
 * as a webhook runs after that. Never used in production.
 */
export class SimulatedMercadoPagoClient implements MercadoPagoClient {
  readonly mode = 'simulator' as const;
  private readonly orders = new Map<string, SimOrder>();

  constructor(private readonly webUrl: string) {}

  createOrder(input: CreateOrderInput): Promise<MpOrder> {
    const existing = [...this.orders.values()].find(
      (o) => o.idempotencyKey === input.idempotencyKey,
    );
    if (existing) return Promise.resolve(this.view(existing));
    const order: SimOrder = {
      id: `ORDSIM${randomBytes(10).toString('hex').toUpperCase()}`,
      status: 'created',
      externalReference: input.externalReference,
      totalAmount: input.totalAmount,
      idempotencyKey: input.idempotencyKey,
      payments: [],
      refunds: [],
    };
    this.orders.set(order.id, order);
    return Promise.resolve(this.view(order));
  }

  getOrder(orderId: string): Promise<MpOrder> {
    return Promise.resolve(this.view(this.require(orderId)));
  }

  refund(
    orderId: string,
    paymentId: string,
    amount: string,
    idempotencyKey: string,
  ): Promise<MpRefundResult> {
    const order = this.require(orderId);
    const repeated = order.refunds.find((r) => r.key === idempotencyKey);
    if (repeated) return Promise.resolve({ refundId: repeated.id, status: repeated.status });
    if (!order.payments.some((p) => p.id === paymentId && p.status === 'processed')) {
      return Promise.reject(new MercadoPagoError(409, { message: 'cannot_refund_order' }));
    }
    const refund = {
      id: `REFSIM${randomBytes(8).toString('hex').toUpperCase()}`,
      amount,
      status: 'processed',
      key: idempotencyKey,
    };
    order.refunds.push(refund);
    const refunded = order.refunds.reduce((acc, r) => acc + Math.round(Number(r.amount) * 100), 0);
    if (refunded >= Math.round(Number(order.totalAmount) * 100)) order.status = 'refunded';
    return Promise.resolve({ refundId: refund.id, status: refund.status });
  }

  cancelOrder(orderId: string): Promise<boolean> {
    const order = this.orders.get(orderId);
    if (!order || order.status !== 'created') return Promise.resolve(false);
    order.status = 'canceled';
    return Promise.resolve(true);
  }

  /** The buyer pays (or fails to) on the simulator page. */
  settle(orderId: string, outcome: 'approve' | 'reject'): MpOrder {
    const order = this.require(orderId);
    if (order.status === 'created' || order.status === 'failed') {
      const approved = outcome === 'approve';
      order.payments.push({
        id: `PAYSIM${randomBytes(8).toString('hex').toUpperCase()}`,
        status: approved ? 'processed' : 'failed',
        amount: order.totalAmount,
      });
      order.status = approved ? 'processed' : 'failed';
    }
    return this.view(order);
  }

  find(orderId: string): MpOrder | null {
    const order = this.orders.get(orderId);
    return order ? this.view(order) : null;
  }

  private require(orderId: string): SimOrder {
    const order = this.orders.get(orderId);
    if (!order) throw new MercadoPagoError(404, { message: 'order_not_found' });
    return order;
  }

  private view(o: SimOrder): MpOrder {
    return {
      id: o.id,
      status: o.status,
      externalReference: o.externalReference,
      checkoutUrl: `${this.webUrl}/pago-de-prueba/${o.id}`,
      payments: o.payments.map((p) => ({ ...p })),
      refunds: o.refunds.map(({ id, amount, status }) => ({ id, amount, status })),
      raw: { simulated: true, id: o.id, status: o.status },
    };
  }
}

/** Production without credentials: online checkout is off, everything else keeps working. */
export class DisabledMercadoPagoClient implements MercadoPagoClient {
  readonly mode = 'disabled' as const;
  private readonly logger = new Logger('MercadoPago');

  createOrder(): Promise<MpOrder> {
    this.logger.warn('MP_ACCESS_TOKEN is not set: online payment is disabled');
    return Promise.reject(new ServiceUnavailableException(UNAVAILABLE));
  }
  getOrder(): Promise<MpOrder> {
    return Promise.reject(new ServiceUnavailableException(UNAVAILABLE));
  }
  refund(): Promise<MpRefundResult> {
    return Promise.reject(new ServiceUnavailableException(UNAVAILABLE));
  }
  cancelOrder(): Promise<boolean> {
    return Promise.resolve(false);
  }
}

/** Mercado Pago's payment status → ours. */
export function paymentStatusOf(
  status: MpPaymentStatus,
): 'PENDING' | 'APPROVED' | 'REJECTED' | 'REFUNDED' | 'CANCELLED' {
  switch (status) {
    case 'processed':
      return 'APPROVED';
    case 'refunded':
      return 'REFUNDED';
    case 'canceled':
      return 'CANCELLED';
    case 'failed':
    case 'charged_back':
      return 'REJECTED';
    default:
      return 'PENDING';
  }
}
