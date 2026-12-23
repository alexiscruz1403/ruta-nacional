import { randomUUID } from 'node:crypto';
import { multiplyPrice, percentOf, segmentPrice } from '@boleteria/shared';
import { type Prisma } from '../../../generated/prisma/client';
import { generateCode } from '../../booking/booking-rules';
import { newQrNonce } from '../../tickets/qr';
import { type Random, between, chance, pick } from '../random';
import { BOX_OFFICE_HOURS, hourInBuenosAires, onlinePace, saleLeadMs } from '../sales-pace';
import { type TripPlan, planPassenger } from '../trip-plan';
import { type Person, emailName, randomDni, randomPerson } from './people-data';

const MINUTE = 60_000;
/** Marks a payment no provider knows about: its refunds are settled here. */
export const SIMULATED_PAYMENT = { simulated: true } as const;

export interface SeedStop {
  id: string;
  stopId: string;
  name: string;
  city: string;
  stopOrder: number;
  minutesFromStart: number;
  dwellMinutes: number;
  fareFromStart: string;
}

export interface SeedTrip {
  id: string;
  lineCode: string;
  departureAt: Date;
  stops: SeedStop[];
  plan: TripPlan;
  /** Set on cancelled trips. */
  cancelled: { at: Date; reason: string } | null;
  capacity: number;
  /** Segments already sold, by seat number. */
  taken: Map<number, { from: number; to: number }[]>;
}

export interface SeedAccount {
  id: string;
  email: string;
  fullName: string;
}

export interface SeedBranch {
  id: string;
  sellerId: string;
}

export interface SalesRows {
  purchases: Prisma.PurchaseCreateManyInput[];
  tickets: Prisma.TicketCreateManyInput[];
  payments: Prisma.PaymentCreateManyInput[];
  refunds: Prisma.RefundCreateManyInput[];
  auditLogs: Prisma.AuditLogCreateManyInput[];
}

export interface SalesContext {
  now: Date;
  random: Random;
  refundPercent: number;
  /** Sales before this day leave no audit entry: the log starts here. */
  auditFrom: Date;
  customers: readonly SeedAccount[];
  /** Branches of the cities the trip goes through, then all of them. */
  branchesOf: (trip: SeedTrip) => readonly SeedBranch[];
  allBranches: readonly SeedBranch[];
  rows: SalesRows;
  codes: Set<string>;
}

function uniqueCode(prefix: 'BL' | 'TK', codes: Set<string>): string {
  for (;;) {
    const code = generateCode(prefix);
    if (codes.has(code)) continue;
    codes.add(code);
    return code;
  }
}

export interface Sale {
  from: number;
  to: number;
  seats: readonly number[];
  paidAt: Date;
  /** Null for online sales. */
  branch: SeedBranch | null;
  account?: SeedAccount;
  passengers?: readonly Person[];
  /** Tickets the buyer cancels, inside the policy. */
  cancel?: number;
}

/** Free seats for a segment, in order. */
export function freeSeats(trip: SeedTrip, from: number, to: number): number[] {
  const seats: number[] = [];
  for (let seat = 1; seat <= trip.capacity; seat++) {
    const taken = trip.taken.get(seat);
    if (!taken?.some((t) => t.from < to && from < t.to)) seats.push(seat);
  }
  return seats;
}

/** What a passenger's ticket looks like at `now`, following the plan of the trip. */
function boardingOf(trip: SeedTrip, id: string, from: number, to: number, now: Date) {
  const planned = planPassenger(trip.plan, { id, fromOrder: from, toOrder: to });
  if (planned.boardedAt && planned.boardedAt <= now) {
    const alighted = planned.alightedAt !== null && planned.alightedAt <= now;
    return {
      boardingStatus: alighted ? ('ALIGHTED' as const) : ('BOARDED' as const),
      boardedAt: planned.boardedAt,
      boardedStopOrder: from,
      alightedAt: alighted ? planned.alightedAt : null,
    };
  }
  const left = trip.plan.stops.find((s) => s.stopOrder === from)?.departureAt;
  return { boardingStatus: left && left <= now ? ('NO_SHOW' as const) : ('PENDING' as const) };
}

/** Adds one paid purchase with its tickets, payment, refund and audit entries. */
export function addSale(trip: SeedTrip, sale: Sale, ctx: SalesContext): void {
  const { rows, random, now } = ctx;
  const { from, to, seats, paidAt, branch } = sale;
  const origin = trip.stops.find((s) => s.stopOrder === from)!;
  const destination = trip.stops.find((s) => s.stopOrder === to)!;
  const price = segmentPrice(origin.fareFromStart, destination.fareFromStart);
  const total = multiplyPrice(price, seats.length);
  const purchaseId = randomUUID();
  const paymentId = randomUUID();
  const code = uniqueCode('BL', ctx.codes);
  const passengers = seats.map((_, i) => sale.passengers?.[i] ?? randomPerson(random));
  const buyer = passengers[0]!;

  // A cancelled trip gives back everything; a buyer who cancels, the share of the policy.
  const cancelledAt = trip.cancelled?.at ?? new Date(+paidAt + 3 * 3_600_000);
  const cancelCount = trip.cancelled
    ? seats.length
    : cancelledAt <= now
      ? Math.min(sale.cancel ?? 0, seats.length)
      : 0;
  const refundEach = trip.cancelled ? price : percentOf(price, ctx.refundPercent);
  const refund = multiplyPrice(refundEach, cancelCount);

  for (const [i, seatNumber] of seats.entries()) {
    const cancelled = i < cancelCount;
    if (!cancelled) {
      const taken = trip.taken.get(seatNumber);
      if (taken) taken.push({ from, to });
      else trip.taken.set(seatNumber, [{ from, to }]);
    }
    const id = randomUUID();
    rows.tickets.push({
      id,
      code: uniqueCode('TK', ctx.codes),
      purchaseId,
      tripId: trip.id,
      seatNumber,
      fromOrder: from,
      toOrder: to,
      originStopId: origin.stopId,
      destinationStopId: destination.stopId,
      passengerFirstName: passengers[i]!.firstName,
      passengerLastName: passengers[i]!.lastName,
      docType: 'DNI',
      docNumber: randomDni(random),
      price,
      createdAt: paidAt,
      ...(cancelled
        ? { status: 'CANCELLED', boardingStatus: 'PENDING', cancelledAt, refundAmount: refundEach }
        : {
            status: 'CONFIRMED',
            qrNonce: newQrNonce(),
            ...boardingOf(trip, id, from, to, now),
          }),
    });
  }

  rows.purchases.push({
    id: purchaseId,
    code,
    channel: branch ? 'BOX_OFFICE' : 'ONLINE',
    branchId: branch?.id ?? null,
    sellerId: branch?.sellerId ?? null,
    userId: sale.account?.id ?? null,
    buyerName: sale.account?.fullName ?? `${buyer.firstName} ${buyer.lastName}`,
    // .example never reaches a real mailbox (RFC 2606).
    buyerEmail: branch
      ? null
      : (sale.account?.email ?? `${emailName(buyer)}.${between(random, 10, 999)}@correo.example`),
    total,
    status:
      cancelCount === 0 ? 'PAID' : cancelCount === seats.length ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
    expiresAt: paidAt,
    paidAt,
    createdAt: new Date(+paidAt - between(random, 2, 8) * MINUTE),
  });

  const provider = branch ? (chance(random, 0.6) ? 'CASH' : 'CARD') : 'MERCADO_PAGO';
  // Cash comes in 1,000 peso notes.
  const received = Math.ceil(Number(total) / 1000) * 1000;
  rows.payments.push({
    id: paymentId,
    purchaseId,
    provider,
    providerRef: `${provider === 'CASH' ? 'CASH' : provider === 'CARD' ? 'POS' : 'SIM'}-${purchaseId}`,
    status: 'APPROVED',
    amount: total,
    amountReceived: provider === 'CASH' ? received.toFixed(2) : null,
    ...(provider === 'MERCADO_PAGO' ? { raw: SIMULATED_PAYMENT } : {}),
    recordedById: branch?.sellerId ?? null,
    createdAt: paidAt,
  });

  const audit = (entry: Omit<Prisma.AuditLogCreateManyInput, 'entity' | 'entityId'>) => {
    if ((entry.createdAt as Date) < ctx.auditFrom) return;
    rows.auditLogs.push({ ...entry, entity: 'purchases', entityId: purchaseId });
  };
  if (branch) {
    audit({
      userId: branch.sellerId,
      action: provider === 'CASH' ? 'CASH_PAYMENT' : 'CARD_PAYMENT',
      meta: {
        code,
        total,
        ...(provider === 'CASH'
          ? {
              amountReceived: received.toFixed(2),
              change: (received - Number(total)).toFixed(2),
            }
          : {}),
      },
      createdAt: paidAt,
    });
  } else {
    audit({ action: 'PAID', meta: { code, total, late: false }, createdAt: paidAt });
  }

  if (cancelCount > 0) {
    const reason = trip.cancelled
      ? `Viaje cancelado: ${trip.cancelled.reason}`
      : `Cancelación de ${cancelCount} boleto${cancelCount === 1 ? '' : 's'}`;
    const userId = trip.cancelled ? null : (sale.account?.id ?? null);
    rows.refunds.push({
      purchaseId,
      paymentId,
      amount: refund,
      reason,
      status: 'DONE',
      providerRef: provider === 'MERCADO_PAGO' ? `SIM-R-${purchaseId}` : null,
      requestedById: userId,
      createdAt: cancelledAt,
    });
    audit({
      userId,
      action: 'REFUNDED',
      meta: { code, amount: refund, reason, provider },
      createdAt: cancelledAt,
    });
  }
}

/** A hold nobody paid: its seats went back on sale. */
function addAbandoned(
  trip: SeedTrip,
  from: number,
  to: number,
  seat: number,
  at: Date,
  ctx: SalesContext,
): void {
  const origin = trip.stops.find((s) => s.stopOrder === from)!;
  const destination = trip.stops.find((s) => s.stopOrder === to)!;
  const price = segmentPrice(origin.fareFromStart, destination.fareFromStart);
  const buyer = randomPerson(ctx.random);
  const purchaseId = randomUUID();
  const expiresAt = new Date(+at + 10 * MINUTE);
  ctx.rows.purchases.push({
    id: purchaseId,
    code: uniqueCode('BL', ctx.codes),
    channel: 'ONLINE',
    buyerName: `${buyer.firstName} ${buyer.lastName}`,
    buyerEmail: `${emailName(buyer)}.${between(ctx.random, 10, 999)}@correo.example`,
    total: price,
    status: 'EXPIRED',
    expiresAt,
    createdAt: at,
  });
  ctx.rows.tickets.push({
    id: randomUUID(),
    code: uniqueCode('TK', ctx.codes),
    purchaseId,
    tripId: trip.id,
    seatNumber: seat,
    fromOrder: from,
    toOrder: to,
    originStopId: origin.stopId,
    destinationStopId: destination.stopId,
    passengerFirstName: buyer.firstName,
    passengerLastName: buyer.lastName,
    docType: 'DNI',
    docNumber: randomDni(ctx.random),
    price,
    status: 'EXPIRED',
    boardingStatus: 'PENDING',
    holdExpiresAt: expiresAt,
    createdAt: at,
  });
}

/** Most passengers ride end to end; the rest get on or off on the way. */
export function pickSegment(random: Random, stopCount: number): { from: number; to: number } {
  const from = chance(random, 0.6) ? 1 : between(random, 1, stopCount - 1);
  const to = chance(random, 0.6) ? stopCount : between(random, from + 1, stopCount);
  return { from, to };
}

/** When a sale of the trip is made, at an hour its channel sells. */
function saleTime(trip: SeedTrip, online: boolean, random: Random): Date {
  let at = new Date(+trip.departureAt - 30 * MINUTE);
  for (let i = 0; i < 12; i++) {
    at = new Date(+trip.departureAt - Math.max(30 * MINUTE, saleLeadMs(random)));
    const hour = hourInBuenosAires(at);
    if (online ? chance(random, onlinePace(at)) : isOpen(hour)) break;
  }
  return at;
}
const isOpen = (hour: number) => hour >= BOX_OFFICE_HOURS.from && hour < BOX_OFFICE_HOURS.to;

/**
 * Sells a trip up to `load` (0 to 1) of its seat-segments. Every sale gets its own moment: the
 * ones later than now are not made yet, so a trip that leaves tomorrow is half sold and one of
 * next month nearly empty, and the simulation goes on from there.
 */
export function sellTrip(trip: SeedTrip, load: number, ctx: SalesContext): void {
  const { random, now } = ctx;
  const count = trip.stops.length;
  const target = trip.capacity * (count - 1) * load;
  const local = ctx.branchesOf(trip);
  let sold = 0;
  for (let attempt = 0; attempt < 400 && sold < target; attempt++) {
    const { from, to } = pickSegment(random, count);
    const wanted = pick(random, [1, 1, 1, 2, 2, 3]);
    const channelOnline = chance(random, 0.62);
    let paidAt = saleTime(trip, channelOnline, random);
    // No lead time found inside the opening hours: that sale was made online.
    const online = channelOnline || !isOpen(hourInBuenosAires(paidAt));
    if (trip.cancelled && paidAt >= trip.cancelled.at) {
      paidAt = new Date(+trip.cancelled.at - between(random, 30, 2880) * MINUTE);
    }
    sold += wanted * (to - from);
    if (paidAt > now) continue;
    const free = freeSeats(trip, from, to);
    if (free.length === 0) continue;
    const start = between(random, 0, Math.max(0, free.length - wanted));
    if (online && chance(random, 0.04)) addAbandoned(trip, from, to, free[start]!, paidAt, ctx);
    const seats = free.slice(start, start + wanted);
    const account = online && chance(random, 0.35) ? pick(random, ctx.customers) : undefined;
    const [firstName = '', lastName = ''] = account?.fullName.split(' ') ?? [];
    addSale(
      trip,
      {
        from,
        to,
        seats,
        paidAt,
        branch: online
          ? null
          : pick(random, local.length > 0 && chance(random, 0.85) ? local : ctx.allBranches),
        ...(account ? { account, passengers: [{ firstName, lastName }] } : {}),
        // Only with time to spare: the policy closes 24 hours before.
        cancel:
          online && +trip.departureAt - +paidAt > 2 * 86_400_000 && chance(random, 0.07)
            ? between(random, 1, seats.length)
            : 0,
      },
      ctx,
    );
  }
}
