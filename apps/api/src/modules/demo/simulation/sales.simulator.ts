import { Injectable, Logger } from '@nestjs/common';
import { type RequestUser } from '../../../common/auth/auth-user';
import { type Role } from '@boleteria/shared';
import { type Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { type Actor } from '../../booking/booking-rules';
import { BookingService } from '../../booking/booking.service';
import { PaymentsService } from '../../payments/payments.service';
import { RefundsService } from '../../payments/refunds.service';
import { takenSeats } from '../../search/availability';
import { between, chance, pick } from '../random';
import { MAX_LEAD_DAYS, isBoxOfficeOpen, onlinePace, soldShare } from '../sales-pace';
import { LINES } from '../seed/network-data';
import { emailName, randomDni, randomPerson } from '../seed/people-data';
import { pickSegment } from '../seed/sales';
import { planLoad } from '../trip-plan';
import { actAs } from './act-as';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Nobody buys this close to the departure: a real visitor may be boarding. */
const LAST_SALE_MS = 10 * MINUTE;
/** The trips on sale change slowly; what is free is always checked at the time of the sale. */
const CATALOG_TTL_MS = 10 * MINUTE;
/** After a pause the simulation goes on from now: it does not sell what it missed. */
const MAX_ELAPSED_MS = MINUTE;
const MAX_SALES_PER_TICK = 4;
/** Lines created by visitors sell too. */
const DEFAULT_LOAD = [35, 65] as const;

const ONLINE_SHARE = 0.62;
/** Averages of the hourly pace and of the opening hours, so a day sells what the plan says. */
const MEAN_ONLINE_PACE = 0.58;
const OPEN_SHARE = 13 / 24;
/** Seats per sale (1.67) by the share of the trip they ride (about 0.8). */
const SEATS_PER_SALE = 1.33;

const tripSelect = {
  id: true,
  departureAt: true,
  vehicle: { select: { capacity: true } },
  route: {
    select: {
      line: { select: { code: true } },
      stops: {
        orderBy: { stopOrder: 'asc' },
        select: {
          stopId: true,
          stopOrder: true,
          boardingAllowed: true,
          alightingAllowed: true,
          stop: { select: { city: true } },
        },
      },
    },
  },
} as const satisfies Prisma.TripSelect;
type SaleTrip = Prisma.TripGetPayload<{ select: typeof tripSelect }>;

interface Pending {
  at: Date;
  /** The user behind it, to leave it alone if somebody signs in with that account. */
  userId: string | null;
  run: (now: Date) => Promise<void>;
}

const user = (id: string, role: Role): RequestUser => ({ id, role });

/**
 * Buyers and sellers of the demo. Each sale takes its time: the seats are held first, so they
 * show as taken on the seat map, and paid some minutes later (or never).
 */
@Injectable()
export class SalesSimulator {
  private readonly logger = new Logger(SalesSimulator.name);
  private catalog: { at: number; trips: SaleTrip[] } | null = null;
  private lastTick: number | null = null;
  private pending: Pending[] = [];
  random = Math.random;

  constructor(
    private readonly prisma: PrismaService,
    private readonly booking: BookingService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
  ) {}

  /** Forgets everything in memory (the data was replaced). */
  clear(): void {
    this.catalog = null;
    this.lastTick = null;
    this.pending = [];
  }

  async tick(now: Date, connected: ReadonlySet<string>): Promise<void> {
    await this.settle(now, connected);
    const elapsed = Math.min(MAX_ELAPSED_MS, +now - (this.lastTick ?? +now));
    this.lastTick = +now;
    if (elapsed <= 0) return;

    const trips = await this.tripsOnSale(now);
    const weights = trips.map((t) => expectedSales(t, now, elapsed));
    const expected = weights.reduce((a, b) => a + b, 0);
    const online = (expected * ONLINE_SHARE * onlinePace(now)) / MEAN_ONLINE_PACE;
    const boxOffice = isBoxOfficeOpen(now) ? (expected * (1 - ONLINE_SHARE)) / OPEN_SHARE : 0;
    const sales = [
      ...Array<boolean>(this.howMany(online)).fill(true),
      ...Array<boolean>(this.howMany(boxOffice)).fill(false),
    ].slice(0, MAX_SALES_PER_TICK);
    for (const isOnline of sales) {
      const trip = this.pickWeighted(trips, weights, expected);
      if (!trip) continue;
      await this.attempt(() =>
        isOnline ? this.sellOnline(trip, now, connected) : this.sellAtBranch(trip, now, connected),
      );
    }
  }

  /** Payments and cancellations whose moment came. */
  async settle(now: Date, connected: ReadonlySet<string>): Promise<void> {
    const due = this.pending.filter((p) => p.at <= now);
    this.pending = this.pending.filter((p) => p.at > now);
    for (const p of due) {
      // Their hold expires by itself, like that of anybody who leaves.
      if (p.userId && connected.has(p.userId)) continue;
      await this.attempt(() => p.run(now));
    }
  }

  /** A guest or a registered customer: holds, fills in the passengers and pays, or leaves. */
  async sellOnline(trip: SaleTrip, now: Date, connected: ReadonlySet<string>): Promise<void> {
    const customer = chance(this.random, 0.35)
      ? await this.randomUser('CUSTOMER', connected)
      : null;
    const hold = await this.hold(
      trip,
      'ONLINE',
      customer ? user(customer.id, 'CUSTOMER') : undefined,
    );
    if (!hold) return;
    const { code, actor, seats } = hold;
    const userId = customer?.id ?? null;
    if (chance(this.random, 0.08)) return;

    this.later(now, [1, 5], userId, async (paidAt) => {
      const { id, tickets } = await this.fillPassengers(code, actor, customer?.fullName ?? null);
      await actAs(null, () => this.payments.confirmSimulated(id));
      // Only with time to spare: the policy closes 24 hours before.
      const early = +trip.departureAt - +paidAt > 2 * DAY;
      if (!early || !chance(this.random, 0.07)) return;
      const cancelled = tickets.slice(0, between(this.random, 1, seats));
      this.later(paidAt, [15, 180], userId, async () => {
        await actAs(userId, () =>
          this.refunds.cancelTickets(code, { ticketCodes: cancelled }, actor),
        );
      });
    });
  }

  /** A seller, usually of a branch the trip goes through, in cash or with a card. */
  async sellAtBranch(trip: SaleTrip, now: Date, connected: ReadonlySet<string>): Promise<void> {
    const cities = trip.route.stops.map((s) => s.stop.city);
    const local = chance(this.random, 0.85)
      ? await this.randomUser('SELLER', connected, { branch: { city: { in: cities } } })
      : null;
    const seller = local ?? (await this.randomUser('SELLER', connected));
    if (!seller) return;
    const hold = await this.hold(trip, 'BOX_OFFICE', user(seller.id, 'SELLER'));
    if (!hold) return;
    const { code, actor } = hold;

    this.later(now, [0.5, 2], seller.id, async () => {
      const { total } = await this.fillPassengers(code, actor, null);
      // Cash comes in 1,000 peso notes.
      const received = (Math.ceil(Number(total) / 1000) * 1000).toFixed(2);
      await actAs(seller.id, () =>
        this.payments.boxOffice(
          code,
          chance(this.random, 0.6)
            ? { method: 'CASH', amountReceived: received }
            : {
                method: 'CARD',
                operationNumber: String(between(this.random, 10_000_000, 99_999_999)),
              },
          actor,
        ),
      );
    });
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────

  /** Holds free seats next to each other, or null when the trip sold what it had to. */
  private async hold(
    trip: SaleTrip,
    channel: 'ONLINE' | 'BOX_OFFICE',
    buyer: RequestUser | undefined,
  ): Promise<{ code: string; actor: Actor; seats: number } | null> {
    const { stops } = trip.route;
    const segment = pickSegment(this.random, stops.length);
    const from = stops[segment.from - 1]!;
    const to = stops[segment.to - 1]!;
    if (!from.boardingAllowed || !to.alightingAllowed) return null;

    const capacity = trip.vehicle!.capacity;
    const [taken, [sold]] = await Promise.all([
      takenSeats(this.prisma, trip.id, from.stopOrder, to.stopOrder),
      this.prisma.$queryRaw<{ n: number }[]>`
        SELECT coalesce(sum(to_order - from_order), 0)::int AS n FROM tickets
        WHERE trip_id = ${trip.id}::uuid AND status IN ('HELD', 'CONFIRMED')`,
    ]);
    // There is always room for a real visitor.
    if (sold!.n >= capacity * (stops.length - 1) * loadOf(trip)) return null;
    const free: number[] = [];
    for (let seat = 1; seat <= capacity; seat++) if (!taken.has(seat)) free.push(seat);
    const wanted = Math.min(free.length, pick(this.random, [1, 1, 1, 2, 2, 3]));
    if (wanted === 0) return null;
    const start = between(this.random, 0, free.length - wanted);

    const { result, token } = await actAs(buyer?.id ?? null, () =>
      this.booking.hold(
        trip.id,
        {
          fromStopId: from.stopId,
          toStopId: to.stopId,
          seats: free.slice(start, start + wanted),
          channel,
        },
        buyer,
      ),
    );
    return { code: result.code, actor: buyer ? { user: buyer } : { token }, seats: wanted };
  }

  private async fillPassengers(code: string, actor: Actor, buyerName: string | null) {
    const { purchase } = await this.booking.load(code, actor, 'write');
    const held = purchase.tickets.filter((t) => t.status === 'HELD');
    const people = held.map(() => randomPerson(this.random));
    if (buyerName && people[0]) {
      const [firstName = '', ...rest] = buyerName.split(' ');
      people[0] = { firstName, lastName: rest.join(' ') || firstName };
    }
    const guest = purchase.channel === 'ONLINE' && !actor.user && people[0];
    await actAs(actor.user?.id ?? null, () =>
      this.booking.setPassengers(
        code,
        {
          // .example never reaches a real mailbox (RFC 2606).
          ...(guest
            ? {
                buyerEmail: `${emailName(guest)}.${between(this.random, 10, 999)}@correo.example`,
              }
            : {}),
          passengers: held.map((t, i) => ({
            ticketCode: t.code,
            firstName: people[i]!.firstName,
            lastName: people[i]!.lastName,
            docType: 'DNI' as const,
            docNumber: randomDni(this.random),
          })),
        },
        actor,
      ),
    );
    return {
      id: purchase.id,
      total: purchase.total.toFixed(2),
      tickets: held.map((t) => t.code),
    };
  }

  private async randomUser(
    role: Role,
    connected: ReadonlySet<string>,
    where: Prisma.UserWhereInput = {},
  ): Promise<{ id: string; fullName: string } | null> {
    const users = await this.prisma.user.findMany({
      where: {
        ...where,
        role,
        active: true,
        id: { notIn: [...connected] },
        // Accounts opened by visitors are theirs, even after they leave.
        email: { endsWith: role === 'CUSTOMER' ? '.example' : '@demo.com' },
        ...(role === 'SELLER' ? { branchId: { not: null } } : {}),
      },
      select: { id: true, fullName: true },
    });
    return users.length ? pick(this.random, users) : null;
  }

  private async tripsOnSale(now: Date): Promise<SaleTrip[]> {
    if (!this.catalog || +now - this.catalog.at > CATALOG_TTL_MS) {
      const trips = await this.prisma.trip.findMany({
        where: {
          status: 'SCHEDULED',
          vehicleId: { not: null },
          departureAt: { gt: now, lt: new Date(+now + MAX_LEAD_DAYS * DAY) },
        },
        select: tripSelect,
      });
      this.catalog = { at: +now, trips: trips.filter((t) => t.route.stops.length >= 2) };
    }
    return this.catalog.trips.filter((t) => +t.departureAt - +now > LAST_SALE_MS);
  }

  /** Whole number whose average is `expected`. */
  private howMany(expected: number): number {
    const whole = Math.floor(expected);
    return whole + (chance(this.random, expected - whole) ? 1 : 0);
  }

  private pickWeighted(
    trips: readonly SaleTrip[],
    weights: readonly number[],
    total: number,
  ): SaleTrip | null {
    let left = this.random() * total;
    for (const [i, trip] of trips.entries()) {
      left -= weights[i]!;
      if (left < 0) return trip;
    }
    return null;
  }

  private later(
    now: Date,
    [min, max]: readonly [number, number],
    userId: string | null,
    run: Pending['run'],
  ): void {
    const at = new Date(+now + (min + (max - min) * this.random()) * MINUTE);
    this.pending.push({ at, userId, run });
  }

  /** Seats taken by a real buyer, a trip cancelled meanwhile: that sale is lost, like in life. */
  private async attempt(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      this.logger.debug(`Sale lost: ${(error as Error).message}`);
    }
  }
}

const loadOf = (trip: SaleTrip): number =>
  planLoad(trip.id, LINES.find((l) => l.code === trip.route.line.code)?.load ?? DEFAULT_LOAD);

/** Sales the trip should make in the next `elapsed` ms, following the curve of the seed. */
function expectedSales(trip: SaleTrip, now: Date, elapsed: number): number {
  const left = +trip.departureAt - +now;
  const share = soldShare(left - elapsed) - soldShare(left);
  return (trip.vehicle!.capacity * loadOf(trip) * share) / SEATS_PER_SALE;
}
