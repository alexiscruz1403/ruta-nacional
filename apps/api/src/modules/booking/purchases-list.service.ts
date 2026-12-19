import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  CSV_MAX_ROWS,
  type ListPurchasesQuery,
  type Paginated,
  type PurchaseListItem,
  addDays,
  zonedToUtc,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { EMAIL_VERIFIED_EVENT, type EmailVerifiedEvent } from '../auth/auth.service';
import { addMinutes } from '../trips/trip-rules';

const listInclude = {
  branch: { select: { name: true } },
  tickets: {
    orderBy: { seatNumber: 'asc' },
    include: {
      originStop: { select: { id: true, name: true, city: true } },
      destinationStop: { select: { id: true, name: true, city: true } },
      trip: {
        select: {
          departureAt: true,
          route: { select: { line: { select: { code: true } }, stops: true } },
        },
      },
    },
  },
} as const satisfies Prisma.PurchaseInclude;

type ListRow = Prisma.PurchaseGetPayload<{ include: typeof listInclude }>;

/** Purchase lists: the back office (SPEC §7, GET /purchases) and Mis compras (GET /me/purchases). */
@Injectable()
export class PurchasesListService {
  private readonly logger = new Logger(PurchasesListService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Sellers only see their branch; holds never paid are left out unless asked by status. */
  async list(q: ListPurchasesQuery, user: RequestUser): Promise<Paginated<PurchaseListItem>> {
    const where: Prisma.PurchaseWhereInput = { ...this.filters(q) };
    if (user.role === 'SELLER') where.branchId = await this.sellerBranch(user);
    return this.page(where, q);
  }

  private async sellerBranch(user: RequestUser): Promise<string> {
    const seller = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { branchId: true },
    });
    return seller?.branchId ?? '00000000-0000-0000-0000-000000000000';
  }

  /**
   * Every purchase that matches the filters, for the CSV (one more than the limit, so the
   * caller can tell the export is too big).
   */
  async exportRows(q: ListPurchasesQuery, user: RequestUser): Promise<PurchaseListItem[]> {
    const where: Prisma.PurchaseWhereInput = { ...this.filters(q) };
    if (user.role === 'SELLER') where.branchId = await this.sellerBranch(user);
    const rows = await this.prisma.purchase.findMany({
      where,
      include: listInclude,
      orderBy: { createdAt: 'desc' },
      take: CSV_MAX_ROWS + 1,
    });
    return rows.map(toItem);
  }

  /** The customer's purchases: their own and those linked by their confirmed email. */
  mine(q: ListPurchasesQuery, user: RequestUser): Promise<Paginated<PurchaseListItem>> {
    return this.page(
      { ...this.filters(q), userId: user.id, status: q.status ?? { not: 'PENDING_PAYMENT' } },
      q,
    );
  }

  /**
   * An account that confirms its email gets every purchase made with it (SPEC RF21); later
   * ones are linked when the passengers are saved.
   */
  @OnEvent(EMAIL_VERIFIED_EVENT)
  async linkPurchases(event: EmailVerifiedEvent): Promise<void> {
    const { count } = await this.prisma.purchase.updateMany({
      where: { buyerEmail: event.email, userId: null },
      data: { userId: event.userId },
    });
    if (count) this.logger.log(`Linked ${count} purchases to user ${event.userId}`);
  }

  private filters(q: ListPurchasesQuery): Prisma.PurchaseWhereInput {
    const where: Prisma.PurchaseWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.channel) where.channel = q.channel;
    if (q.branchId) where.branchId = q.branchId;
    if (q.from || q.to) {
      where.createdAt = {
        ...(q.from ? { gte: zonedToUtc(q.from, '00:00') } : {}),
        ...(q.to ? { lt: zonedToUtc(addDays(q.to, 1), '00:00') } : {}),
      };
    }
    if (q.q) {
      const text = q.q.trim();
      where.OR = [
        { code: { contains: text.toUpperCase() } },
        { buyerEmail: { contains: text, mode: 'insensitive' } },
        { buyerName: { contains: text, mode: 'insensitive' } },
      ];
    }
    // Purchases without tickets do not exist, but the list needs one to show the trip.
    where.tickets = { some: {} };
    return where;
  }

  private async page(
    where: Prisma.PurchaseWhereInput,
    q: ListPurchasesQuery,
  ): Promise<Paginated<PurchaseListItem>> {
    const [rows, total] = await Promise.all([
      this.prisma.purchase.findMany({
        where,
        include: listInclude,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.purchase.count({ where }),
    ]);
    return paginated(rows.map(toItem), total, q);
  }
}

function toItem(p: ListRow): PurchaseListItem {
  const first = p.tickets[0]!;
  const from = first.trip.route.stops.find((s) => s.stopOrder === first.fromOrder);
  const boardingAt = addMinutes(
    first.trip.departureAt,
    (from?.minutesFromStart ?? 0) + (from?.dwellMinutes ?? 0),
  );
  return {
    code: p.code,
    status: p.status,
    channel: p.channel,
    total: p.total.toFixed(2),
    buyerEmail: p.buyerEmail,
    buyerName: p.buyerName,
    branchName: p.branch?.name ?? null,
    lineCode: first.trip.route.line.code,
    origin: {
      stopId: first.originStop.id,
      name: first.originStop.name,
      city: first.originStop.city,
    },
    destination: {
      stopId: first.destinationStop.id,
      name: first.destinationStop.name,
      city: first.destinationStop.city,
    },
    segmentDepartureAt: boardingAt.toISOString(),
    tickets: p.tickets.filter((t) => t.status === 'CONFIRMED' || t.status === 'HELD').length,
    createdAt: p.createdAt.toISOString(),
  };
}
