import { z } from 'zod';
import {
  type PurchaseStatus,
  type SaleChannel,
  purchaseStatusSchema,
  saleChannelSchema,
} from './booking';
import { optionalText, requiredText, uuidSchema } from './common';
import { MONEY_PATTERN, fromCents, percentOf, toCents } from './money';
import { type StopRef } from './search';
import { dateSchema } from './time';

// ─── Payments (SPEC §5.2) ─────────────────────────────────────────────────────

export const PAYMENT_PROVIDERS = ['MERCADO_PAGO', 'CASH', 'CARD'] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
/** Only the method is shown, never the card used (SPEC §5.2). */
export const PAYMENT_PROVIDER_LABELS: Record<PaymentProvider, string> = {
  MERCADO_PAGO: 'Mercado Pago',
  CASH: 'Efectivo en ventanilla',
  CARD: 'Tarjeta en ventanilla',
};

export const PAYMENT_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'REFUNDED',
  'CANCELLED',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** The simplified state the interface shows (SPEC §5.2). */
export type PaymentState = 'ACCEPTED' | 'PENDING' | 'REJECTED';
export const PAYMENT_STATE_LABELS: Record<PaymentState, string> = {
  ACCEPTED: 'Aceptado',
  PENDING: 'Pendiente',
  REJECTED: 'Rechazado',
};

export function paymentStateOf(status: PaymentStatus): PaymentState {
  if (status === 'APPROVED' || status === 'REFUNDED') return 'ACCEPTED';
  if (status === 'PENDING') return 'PENDING';
  return 'REJECTED';
}

export interface PurchasePayment {
  provider: PaymentProvider;
  state: PaymentState;
  /** Mercado Pago payment id or the card terminal's operation number; null for cash. */
  operationNumber: string | null;
  amount: string;
  /** Cash handed over and the change given back (box office). */
  amountReceived: string | null;
  change: string | null;
  createdAt: string;
}

export const REFUND_STATUS_LABELS = {
  PENDING: 'En proceso',
  DONE: 'Hecho',
  FAILED: 'Con error, se reintenta',
} as const;
export type RefundStatus = keyof typeof REFUND_STATUS_LABELS;

export interface PurchaseRefund {
  amount: string;
  reason: string;
  status: RefundStatus;
  provider: PaymentProvider;
  /** Made by an automatic process (late payment, cancelled trip by the job). */
  automatic: boolean;
  createdAt: string;
}

// ─── Online payment ───────────────────────────────────────────────────────────

/** POST /purchases/:code/checkout. */
export interface CheckoutResult {
  checkoutUrl: string;
}

/** The local payment simulator used without Mercado Pago credentials (development and tests). */
export interface SimulatedOrder {
  orderId: string;
  purchaseCode: string;
  total: string;
  status: 'created' | 'processed' | 'failed' | 'canceled' | 'refunded';
}

// ─── Box office ───────────────────────────────────────────────────────────────

const moneyText = (label: string) =>
  z
    .string({ error: `Ingresá ${label}.` })
    .trim()
    .min(1, `Ingresá ${label}.`)
    .regex(MONEY_PATTERN, 'Ingresá un monto válido, con hasta dos decimales.')
    .transform((v) => fromCents(toCents(v.replace(',', '.'))));

/** POST /purchases/:code/box-office-payment: cash with change, or card with the terminal's number. */
export const boxOfficePaymentSchema = z.discriminatedUnion(
  'method',
  [
    z.object({ method: z.literal('CASH'), amountReceived: moneyText('cuánto te dieron') }),
    z.object({
      method: z.literal('CARD'),
      operationNumber: z
        .string({ error: 'Ingresá el número de operación del posnet.' })
        .trim()
        .regex(
          /^[A-Za-z0-9-]{4,30}$/,
          'Ingresá el número de operación del posnet: 4 a 30 letras o números.',
        ),
    }),
  ],
  { error: 'Elegí cómo paga: efectivo o tarjeta.' },
);
export type BoxOfficePaymentInput = z.infer<typeof boxOfficePaymentSchema>;

/** The change to give back, or null when the cash does not cover the total. */
export function changeDue(total: string | number, received: string | number): string | null {
  const diff = toCents(received) - toCents(total);
  return diff < 0 ? null : fromCents(diff);
}

// ─── Cancellation and refunds ─────────────────────────────────────────────────

/** POST /purchases/:code/cancel: the tickets to cancel. */
export const cancelTicketsSchema = z.object({
  ticketCodes: z
    .array(z.string().min(1), { error: 'Elegí los boletos a cancelar.' })
    .min(1, 'Elegí al menos un boleto.')
    .refine((c) => new Set(c).size === c.length, 'Elegiste el mismo boleto dos veces.'),
});
export type CancelTicketsInput = z.infer<typeof cancelTicketsSchema>;

export interface CancelResult {
  cancelled: number;
  refund: string;
}

/** POST /purchases/:code/refund (admins): an amount and why. */
export const refundSchema = z.object({
  amount: moneyText('el monto a reintegrar').refine(
    (v) => toCents(v) > 0,
    'El monto tiene que ser mayor a 0.',
  ),
  reason: requiredText(300, 'El motivo'),
});
export type RefundInput = z.infer<typeof refundSchema>;

export interface CancellationPolicy {
  cancelMinHours: number;
  /** Decimal string, e.g. "80.00". */
  refundPercent: string;
}

export interface CancellationQuote {
  /** Last moment to cancel with the policy's refund. */
  deadline: string;
  /** Before the deadline: the buyer can cancel and gets the policy's %. */
  withinPolicy: boolean;
  /** The bus already left the boarding stop: nobody can cancel. */
  departed: boolean;
  /** Percent applied to these tickets (0 after the deadline). */
  percent: number;
  /** Refund per price, same order. */
  refunds: string[];
  total: string;
}

/**
 * What cancelling tickets gives back (SPEC RF23): the policy's % up to `cancelMinHours` before
 * the departure from the boarding stop, nothing after. Shared by the API and the live dialog.
 */
export function cancellationQuote(input: {
  boardingAt: Date | string;
  now?: Date;
  policy: CancellationPolicy;
  prices: readonly string[];
}): CancellationQuote {
  const now = input.now ?? new Date();
  const boarding = new Date(input.boardingAt);
  const deadline = new Date(boarding.getTime() - input.policy.cancelMinHours * 3_600_000);
  const departed = boarding <= now;
  const withinPolicy = !departed && now <= deadline;
  const percent = withinPolicy ? Number(input.policy.refundPercent) : 0;
  const refunds = input.prices.map((p) => percentOf(p, percent));
  return {
    deadline: deadline.toISOString(),
    withinPolicy,
    departed,
    percent,
    refunds,
    total: fromCents(refunds.reduce((acc, r) => acc + toCents(r), 0)),
  };
}

/**
 * Status of a paid purchase after cancellations and refunds: everything given back → REFUNDED,
 * tickets left with some money back → PARTIALLY_REFUNDED, every ticket cancelled with nothing
 * back → CANCELLED.
 */
export function purchaseStatusAfterRefunds(input: {
  activeTickets: number;
  paid: string;
  refunded: string;
}): PurchaseStatus {
  const refunded = toCents(input.refunded);
  const paid = toCents(input.paid);
  if (paid > 0 && refunded >= paid) return 'REFUNDED';
  if (input.activeTickets > 0) return refunded > 0 ? 'PARTIALLY_REFUNDED' : 'PAID';
  return refunded > 0 ? 'REFUNDED' : 'CANCELLED';
}

// ─── Lists ────────────────────────────────────────────────────────────────────

/** GET /purchases (back office) and GET /me/purchases. */
export const listPurchasesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: purchaseStatusSchema.optional(),
  channel: saleChannelSchema.optional(),
  branchId: uuidSchema.optional(),
  /** Purchase days, both inclusive (Buenos Aires). */
  from: dateSchema('la fecha desde').optional(),
  to: dateSchema('la fecha hasta').optional(),
  /** Purchase code, buyer's email or name. */
  q: optionalText(100),
});
export type ListPurchasesQuery = z.infer<typeof listPurchasesQuerySchema>;

export interface PurchaseListItem {
  code: string;
  status: PurchaseStatus;
  channel: SaleChannel;
  total: string;
  buyerEmail: string | null;
  buyerName: string | null;
  branchName: string | null;
  lineCode: string;
  origin: StopRef;
  destination: StopRef;
  segmentDepartureAt: string;
  tickets: number;
  createdAt: string;
}

// ─── Verification ─────────────────────────────────────────────────────────────

/** GET /public/tickets/verify/:payload: what anyone scanning the QR may see (DESIGN §6.1). */
export interface TicketVerification {
  code: string;
  /** "J. P." */
  initials: string;
  status: 'CONFIRMED' | 'CANCELLED' | 'EXPIRED' | 'HELD';
  lineCode: string;
  origin: StopRef;
  destination: StopRef;
  segmentDepartureAt: string;
  seatNumber: number;
}
