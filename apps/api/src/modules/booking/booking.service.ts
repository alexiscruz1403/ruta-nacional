import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type CancellationPolicy,
  type CreateHoldInput,
  type PaymentProvider,
  type PurchasePayment,
  type HoldResult,
  type PassengersInput,
  type PurchaseDetail,
  type SeatConflictDetails,
  type SeatType,
  type DocType,
  changeDue,
  multiplyPrice,
  paymentStateOf,
  segmentPrice,
  serviceOf,
  sumMoney,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { isExclusionViolation, isUniqueViolation } from '../../common/prisma/errors';
import { type Env } from '../../config/env';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { generateToken, hashToken } from '../auth/tokens';
import { CompanyService } from '../company/company.service';
import { takenSeats } from '../search/availability';
import { isPurchaseLinkToken } from '../tickets/purchase-link';
import { qrContent, qrPayload } from '../tickets/qr';
import { toSegmentStops } from '../search/segment';
import { addMinutes } from '../trips/trip-rules';
import {
  type Actor,
  PURCHASE_CODE,
  canAccess,
  checkSegment,
  describeSeats,
  generateCode,
} from './booking-rules';
import { SEAT_HELD, SEAT_RELEASED, type SeatEvent, expireHolds, groupReleased } from './holds';

const NOT_FOUND = 'No encontramos la compra.';
const HOLD_EXPIRED = 'Tu reserva venció. Elegí los asientos de nuevo.';
const NOT_FOR_SALE = 'Este viaje no está a la venta.';

/** Retries when a random purchase or ticket code is already taken (about 1 in 10⁹). */
const CODE_ATTEMPTS = 3;

const tripInclude = {
  route: {
    include: {
      line: true,
      stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
    },
  },
  vehicle: { include: { layout: { include: { seats: { select: { seatType: true } } } } } },
} as const satisfies Prisma.TripInclude;

export const purchaseInclude = {
  tickets: { orderBy: { seatNumber: 'asc' } },
  payments: { orderBy: { createdAt: 'asc' } },
  refunds: { orderBy: { createdAt: 'asc' }, include: { payment: { select: { provider: true } } } },
  branch: { select: { name: true } },
} as const satisfies Prisma.PurchaseInclude;

export type PurchaseRow = Prisma.PurchaseGetPayload<{ include: typeof purchaseInclude }>;
type TripRow = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

/** The purchase holds tickets of one trip and one segment. */
export interface LoadedPurchase {
  purchase: PurchaseRow;
  tripId: string;
}

@Injectable()
export class BookingService {
  private readonly signingSecret: string;
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly company: CompanyService,
    private readonly events: EventEmitter2,
    config: ConfigService<Env, true>,
  ) {
    this.signingSecret = config.get('SIGNING_SECRET', { infer: true });
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/+$/, '');
  }

  /**
   * Holds seats on a segment (SPEC §5.4), in one transaction: expire stale holds of the trip,
   * validate, create the purchase and one HELD ticket per seat. The EXCLUDE constraint is the
   * guarantee: when two buyers race for a seat, the second insert fails with 23P01 → 409.
   */
  async hold(
    tripId: string,
    input: CreateHoldInput,
    user: RequestUser | undefined,
  ): Promise<{ result: HoldResult; token: string }> {
    // The channel comes from where the hold is made, not from the role: every account buys
    // online on the public site, and only sellers and admins sell at the box office.
    const boxOffice = input.channel === 'BOX_OFFICE';
    if (boxOffice && user?.role !== 'SELLER' && user?.role !== 'ADMIN') {
      throw new ForbiddenException('Tu rol no vende en ventanilla.');
    }
    const [buyer, holdMinutes] = await Promise.all([
      user ? this.prisma.user.findUnique({ where: { id: user.id } }) : null,
      this.company.seatHoldMinutes(),
    ]);
    const token = generateToken();

    for (let attempt = 1; ; attempt++) {
      const seen: { segment?: [number, number] } = {};
      try {
        const created = await this.prisma.$transaction(async (tx) => {
          await expireHolds(tx, tripId);
          const { trip, from, to, price } = await this.validateHold(tx, tripId, input);
          seen.segment = [from.stopOrder, to.stopOrder];
          const expiresAt = addMinutes(new Date(), holdMinutes);
          // Box office sales belong to the seller's branch (admins sell without one); online
          // purchases with a session belong to the account, whatever its role.
          const own = !boxOffice && user ? buyer : null;
          const purchase = await tx.purchase.create({
            data: {
              code: generateCode('BL'),
              channel: boxOffice ? 'BOX_OFFICE' : 'ONLINE',
              userId: own?.id ?? null,
              sellerId: boxOffice ? user!.id : null,
              branchId: boxOffice ? (buyer?.branchId ?? null) : null,
              buyerEmail: own?.email ?? null,
              buyerName: own?.fullName ?? null,
              accessTokenHash: hashToken(token),
              total: multiplyPrice(price, input.seats.length),
              expiresAt,
            },
          });
          await tx.ticket.createMany({
            data: input.seats.map((seatNumber) => ({
              code: generateCode('TK'),
              purchaseId: purchase.id,
              tripId: trip.id,
              seatNumber,
              fromOrder: from.stopOrder,
              toOrder: to.stopOrder,
              originStopId: from.stopId,
              destinationStopId: to.stopId,
              price,
              holdExpiresAt: expiresAt,
            })),
          });
          return { code: purchase.code, expiresAt, segment: [from.stopOrder, to.stopOrder] };
        });
        this.emit(SEAT_HELD, {
          tripId,
          seats: [...input.seats],
          segment: created.segment as [number, number],
        });
        return {
          result: { code: created.code, expiresAt: created.expiresAt.toISOString() },
          token,
        };
      } catch (error) {
        if (isExclusionViolation(error) && seen.segment) {
          throw await this.seatsTaken(tripId, input, seen.segment);
        }
        if (isUniqueViolation(error) && attempt < CODE_ATTEMPTS) continue;
        throw error;
      }
    }
  }

  /**
   * Changes the seats or the segment of a pending purchase (PUT /purchases/:code/holds), so the
   * buyer can go back to the map without losing the hold. In one transaction the held tickets
   * are replaced with the same expiry; passengers carry over by position.
   * If a seat was taken, the transaction rolls back and the old hold stays as it was.
   */
  async changeHolds(code: string, input: CreateHoldInput, actor: Actor): Promise<HoldResult> {
    const { purchase, tripId } = await this.findWritable(code, actor);
    const old = purchase.tickets.filter((t) => t.status === 'HELD');
    const expiresAt = purchase.expiresAt;

    for (let attempt = 1; ; attempt++) {
      const seen: { segment?: [number, number] } = {};
      try {
        const segment = await this.prisma.$transaction(async (tx) => {
          await expireHolds(tx, tripId);
          const { trip, from, to, price } = await this.validateHold(tx, tripId, input);
          seen.segment = [from.stopOrder, to.stopOrder];
          // Never sold, so they leave no trace: the purchase keeps only its current tickets.
          await tx.ticket.deleteMany({ where: { purchaseId: purchase.id, status: 'HELD' } });
          await tx.ticket.createMany({
            data: input.seats.map((seatNumber, i) => {
              const before = old[i];
              return {
                code: generateCode('TK'),
                purchaseId: purchase.id,
                tripId: trip.id,
                seatNumber,
                fromOrder: from.stopOrder,
                toOrder: to.stopOrder,
                originStopId: from.stopId,
                destinationStopId: to.stopId,
                price,
                holdExpiresAt: expiresAt,
                passengerFirstName: before?.passengerFirstName ?? null,
                passengerLastName: before?.passengerLastName ?? null,
                docType: before?.docType ?? null,
                docNumber: before?.docNumber ?? null,
              };
            }),
          });
          await tx.purchase.update({
            where: { id: purchase.id },
            data: { total: multiplyPrice(price, input.seats.length) },
          });
          return [from.stopOrder, to.stopOrder] as [number, number];
        });
        const first = old[0];
        if (first) {
          this.emit(SEAT_RELEASED, {
            tripId,
            seats: old.map((t) => t.seatNumber),
            segment: [first.fromOrder, first.toOrder],
          });
        }
        this.emit(SEAT_HELD, { tripId, seats: [...input.seats], segment });
        return { code: purchase.code, expiresAt: expiresAt.toISOString() };
      } catch (error) {
        if (isExclusionViolation(error) && seen.segment) {
          throw await this.seatsTaken(tripId, input, seen.segment);
        }
        if (isUniqueViolation(error) && attempt < CODE_ATTEMPTS) continue;
        throw error;
      }
    }
  }

  async get(code: string, actor: Actor): Promise<PurchaseDetail> {
    return this.detailOf(await this.find(code, actor, 'read'), actor);
  }

  /** The detail of an already loaded purchase (after the payment or a cancellation). */
  async detailOf({ purchase, tripId }: LoadedPurchase, actor: Actor): Promise<PurchaseDetail> {
    const [trip, policy] = await Promise.all([
      this.prisma.trip.findUniqueOrThrow({ where: { id: tripId }, include: tripInclude }),
      this.company.cancellationPolicy(),
    ]);
    return this.toDetail(purchase, trip, actor, policy);
  }

  /**
   * Buyer's email and one passenger per ticket. A purchase of the account uses its email;
   * anyone else has to send it (the tickets are identified by it, SPEC RF18), except at the box
   * office, where the ticket is printed and the email is optional.
   */
  async setPassengers(code: string, input: PassengersInput, actor: Actor): Promise<PurchaseDetail> {
    const { purchase } = await this.findWritable(code, actor);
    const ownAccount = !!actor.user && purchase.userId === actor.user.id;
    const buyerEmail = ownAccount ? purchase.buyerEmail : (input.buyerEmail ?? null);
    if (!buyerEmail && purchase.channel !== 'BOX_OFFICE') {
      const message = 'Ingresá el email al que te enviamos los boletos.';
      throw new BadRequestException({ message, details: [{ path: ['buyerEmail'], message }] });
    }

    const held = purchase.tickets.filter((t) => t.status === 'HELD');
    const byCode = new Map(input.passengers.map((p) => [p.ticketCode, p]));
    const unknown = input.passengers.filter((p) => !held.some((t) => t.code === p.ticketCode));
    if (unknown.length || byCode.size !== input.passengers.length || byCode.size !== held.length) {
      const message = 'Cargá un pasajero por cada asiento de la reserva.';
      throw new BadRequestException({ message, details: [{ path: ['passengers'], message }] });
    }

    const first = input.passengers[0]!;
    // Purchases made with the email of a confirmed account show up in its history (SPEC RF21).
    const account =
      buyerEmail && !purchase.userId
        ? await this.prisma.user.findFirst({
            where: { email: buyerEmail, emailVerifiedAt: { not: null } },
            select: { id: true },
          })
        : null;
    await this.prisma.$transaction([
      this.prisma.purchase.update({
        where: { id: purchase.id },
        data: {
          buyerEmail,
          buyerName: ownAccount ? purchase.buyerName : `${first.firstName} ${first.lastName}`,
          ...(account ? { userId: account.id } : {}),
        },
      }),
      ...held.map((t) => {
        const p = byCode.get(t.code)!;
        return this.prisma.ticket.update({
          where: { id: t.id },
          data: {
            passengerFirstName: p.firstName,
            passengerLastName: p.lastName,
            docType: p.docType,
            docNumber: p.docNumber,
          },
        });
      }),
    ]);
    return this.get(code, actor);
  }

  /** The buyer gives the seats back (SPEC §7, DELETE /purchases/:code/holds). Idempotent. */
  async release(code: string, actor: Actor): Promise<void> {
    const loaded = await this.find(code, actor, 'write');
    const { purchase, tripId } = loaded;
    if (purchase.status !== 'PENDING_PAYMENT') return;
    const held = purchase.tickets.filter((t) => t.status === 'HELD');
    await this.prisma.$transaction([
      this.prisma.ticket.updateMany({
        where: { purchaseId: purchase.id, status: 'HELD' },
        data: { status: 'EXPIRED' },
      }),
      this.prisma.purchase.update({ where: { id: purchase.id }, data: { status: 'CANCELLED' } }),
    ]);
    const first = held[0];
    if (first) {
      this.emit(SEAT_RELEASED, {
        tripId,
        seats: held.map((t) => t.seatNumber),
        segment: [first.fromOrder, first.toOrder],
      });
    }
  }

  /** Every expired hold, for the job. Returns how many seats were released. */
  async expireAll(): Promise<number> {
    const released = await expireHolds(this.prisma);
    for (const event of groupReleased(released)) this.emit(SEAT_RELEASED, event);
    return released.length;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private emit(name: string, event: SeatEvent): void {
    this.events.emit(name, event);
  }

  /**
   * The checks shared by a new hold and a change of seats: the trip is for sale, the segment is
   * valid and not departed, and the seats exist in the vehicle.
   */
  private async validateHold(tx: Prisma.TransactionClient, tripId: string, input: CreateHoldInput) {
    const trip = await tx.trip.findUnique({
      where: { id: tripId },
      include: {
        route: { include: { stops: { orderBy: { stopOrder: 'asc' } } } },
        vehicle: { include: { layout: { include: { seats: true } } } },
      },
    });
    if (!trip) throw new NotFoundException('No encontramos el viaje.');
    if (trip.status !== 'SCHEDULED' || !trip.vehicle) throw new ConflictException(NOT_FOR_SALE);

    const check = checkSegment(trip.route.stops, input.fromStopId, input.toStopId);
    if (!check.ok) {
      throw new BadRequestException({
        message: check.message,
        details: [{ path: [check.path], message: check.message }],
      });
    }
    const { from, to } = check;
    const boardingAt = addMinutes(trip.departureAt, from.minutesFromStart + from.dwellMinutes);
    if (boardingAt <= new Date()) {
      throw new ConflictException('El viaje ya salió de esa parada.');
    }
    const layoutSeats = new Set(trip.vehicle.layout.seats.map((s) => s.seatNumber));
    const unknown = input.seats.filter((n) => !layoutSeats.has(n));
    if (unknown.length) {
      const message = `${capitalize(describeSeats(unknown))} no existe en este micro.`;
      throw new BadRequestException({ message, details: [{ path: ['seats'], message }] });
    }

    const price = segmentPrice(from.fareFromStart.toFixed(2), to.fareFromStart.toFixed(2));
    return { trip, from, to, price };
  }

  /** 409 with the seats that someone else holds or bought in the meantime. */
  private async seatsTaken(
    tripId: string,
    input: CreateHoldInput,
    [from, to]: [number, number],
  ): Promise<ConflictException> {
    const taken = await takenSeats(this.prisma, tripId, from, to);
    const seats = input.seats.filter((n) => taken.has(n));
    const list = seats.length ? seats : [...input.seats];
    const details: SeatConflictDetails = { seats: list };
    const verb = list.length === 1 ? 'ya no está libre' : 'ya no están libres';
    return new ConflictException({
      message: `${capitalize(describeSeats(list))} ${verb} en ese tramo. Elegí otro.`,
      details,
    });
  }

  /** A purchase still waiting for the payment and within its hold. */
  private async findWritable(code: string, actor: Actor): Promise<LoadedPurchase> {
    const loaded = await this.find(code, actor, 'write');
    if (loaded.purchase.status !== 'PENDING_PAYMENT') throw new ConflictException(HOLD_EXPIRED);
    return loaded;
  }

  /** For the payments and tickets modules: same access rules as the purchase routes. */
  load(code: string, actor: Actor, mode: 'read' | 'write'): Promise<LoadedPurchase> {
    return this.find(code, actor, mode);
  }

  /** True when the token is the signed link of the purchase's emails. */
  isLinkToken(code: string, token: string | undefined): boolean {
    return !!token && isPurchaseLinkToken(this.signingSecret, code, token);
  }

  /**
   * Loads the purchase if the actor may use it; any other case is a 404, so codes cannot be
   * probed. A hold past its expiry is expired on the spot.
   */
  private async find(code: string, actor: Actor, mode: 'read' | 'write'): Promise<LoadedPurchase> {
    if (!PURCHASE_CODE.test(code)) throw new NotFoundException(NOT_FOUND);
    await this.withBranch(actor);
    let purchase = await this.prisma.purchase.findUnique({
      where: { code },
      include: purchaseInclude,
    });
    const link = this.isLinkToken(code, actor.token);
    if (!purchase || !canAccess(purchase, actor, mode, link)) {
      throw new NotFoundException(NOT_FOUND);
    }
    if (purchase.status === 'PENDING_PAYMENT' && purchase.expiresAt <= new Date()) {
      await this.expire(purchase.id);
      purchase = {
        ...purchase,
        status: 'EXPIRED',
        tickets: purchase.tickets.map((t) =>
          t.status === 'HELD' ? { ...t, status: 'EXPIRED' as const } : t,
        ),
      };
    }
    const tripId = purchase.tickets[0]?.tripId;
    if (!tripId) throw new NotFoundException(NOT_FOUND);
    return { purchase, tripId };
  }

  private async expire(purchaseId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.ticket.updateMany({
        where: { purchaseId, status: 'HELD' },
        data: { status: 'EXPIRED' },
      }),
      this.prisma.purchase.updateMany({
        where: { id: purchaseId, status: 'PENDING_PAYMENT' },
        data: { status: 'EXPIRED' },
      }),
    ]);
  }

  /** Sellers only reach the purchases of their branch. */
  private async withBranch(actor: Actor): Promise<void> {
    if (actor.user?.role !== 'SELLER' || actor.branchId !== undefined) return;
    const seller = await this.prisma.user.findUnique({
      where: { id: actor.user.id },
      select: { branchId: true },
    });
    actor.branchId = seller?.branchId ?? null;
  }

  private toDetail(
    p: PurchaseRow,
    trip: TripRow,
    actor: Actor,
    policy: CancellationPolicy,
  ): PurchaseDetail {
    const stops = toSegmentStops(trip.departureAt, trip.route.stops);
    const first = p.tickets[0]!;
    const from = stops.find((s) => s.stopOrder === first.fromOrder)!;
    const to = stops.find((s) => s.stopOrder === first.toOrder)!;
    return {
      code: p.code,
      status: p.status,
      channel: p.channel,
      expiresAt: p.expiresAt.toISOString(),
      total: p.total.toFixed(2),
      buyerEmail: p.buyerEmail,
      ownedByAccount: !!actor.user && p.userId === actor.user.id,
      trip: {
        id: trip.id,
        lineCode: trip.route.line.code,
        lineName: trip.route.line.name,
        routeName: trip.route.name,
        service: serviceOf(trip.vehicle?.layout.seats.map((s) => s.seatType as SeatType) ?? []),
        internalNumber: trip.vehicle?.internalNumber ?? null,
        departureAt: trip.departureAt.toISOString(),
        stops,
      },
      fromOrder: first.fromOrder,
      toOrder: first.toOrder,
      origin: { stopId: from.stopId, name: from.name, city: from.city },
      destination: { stopId: to.stopId, name: to.name, city: to.city },
      segmentDepartureAt: from.departureAt,
      segmentArrivalAt: to.arrivalAt,
      tickets: p.tickets.map((t) => ({
        code: t.code,
        seatNumber: t.seatNumber,
        price: t.price.toFixed(2),
        status: t.status,
        qr:
          t.status === 'CONFIRMED' && t.qrNonce
            ? qrContent(this.webUrl, qrPayload(this.signingSecret, t.id, t.qrNonce))
            : null,
        refundAmount: t.refundAmount?.toFixed(2) ?? null,
        cancelledAt: t.cancelledAt?.toISOString() ?? null,
        passenger:
          t.passengerFirstName && t.passengerLastName && t.docType && t.docNumber
            ? {
                firstName: t.passengerFirstName,
                lastName: t.passengerLastName,
                docType: t.docType as DocType,
                docNumber: t.docNumber,
              }
            : null,
      })),
      payment: toPayment(p.payments),
      refunds: p.refunds.map((r) => ({
        amount: r.amount.toFixed(2),
        reason: r.reason,
        status: r.status,
        provider: r.payment.provider as PaymentProvider,
        automatic: r.requestedById === null,
        createdAt: r.createdAt.toISOString(),
      })),
      refundedTotal: sumMoney(p.refunds.map((r) => r.amount.toFixed(2))),
      cancellation:
        (p.status === 'PAID' || p.status === 'PARTIALLY_REFUNDED') &&
        p.tickets.some((t) => t.status === 'CONFIRMED')
          ? policy
          : null,
      branchName: p.branch?.name ?? null,
      createdAt: p.createdAt.toISOString(),
      paidAt: p.paidAt?.toISOString() ?? null,
    };
  }
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The accepted payment, or the latest attempt (SPEC §5.2: never the card nor the raw answer). */
function toPayment(payments: PurchaseRow['payments']): PurchasePayment | null {
  const p =
    payments.find((x) => x.status === 'APPROVED' || x.status === 'REFUNDED') ?? payments.at(-1);
  if (!p) return null;
  const received = p.amountReceived?.toFixed(2) ?? null;
  return {
    provider: p.provider,
    state: paymentStateOf(p.status),
    operationNumber: p.provider === 'CASH' ? null : p.providerRef.replace(/^CARD-BL-\w+-/, ''),
    amount: p.amount.toFixed(2),
    amountReceived: received,
    change: received ? changeDue(p.amount.toFixed(2), received) : null,
    createdAt: p.createdAt.toISOString(),
  };
}
