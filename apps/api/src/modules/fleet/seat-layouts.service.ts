import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ListSeatLayoutsQuery,
  type Paginated,
  type SeatLayout,
  type SeatLayoutInput,
  type SeatLayoutSummary,
  diffOf,
  numberSeats,
} from '@boleteria/shared';
import { CacheService } from '../../common/cache/cache.service';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

const summaryInclude = {
  decks: { orderBy: { deck: 'asc' } },
  _count: { select: { seats: true, vehicles: true } },
} as const satisfies Prisma.SeatLayoutInclude;
const detailInclude = {
  ...summaryInclude,
  seats: { orderBy: { seatNumber: 'asc' } },
} as const satisfies Prisma.SeatLayoutInclude;

type SummaryRow = Prisma.SeatLayoutGetPayload<{ include: typeof summaryInclude }>;
type DetailRow = Prisma.SeatLayoutGetPayload<{ include: typeof detailInclude }>;

export function toSeatLayoutSummary(l: SummaryRow): SeatLayoutSummary {
  return {
    id: l.id,
    name: l.name,
    decks: l.decks.map((d) => ({ rows: d.rows, cols: d.cols })),
    capacity: l._count.seats,
    vehicleCount: l._count.vehicles,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

export function toSeatLayout(l: DetailRow): SeatLayout {
  return {
    ...toSeatLayoutSummary(l),
    seats: l.seats.map((s) => ({
      id: s.id,
      seatNumber: s.seatNumber,
      deck: s.deck,
      row: s.row,
      col: s.col,
      seatType: s.seatType,
    })),
  };
}

/** Deck sizes in order: the first one is deck 1 (lower). */
function deckRows(input: SeatLayoutInput) {
  return input.decks.map((d, i) => ({ deck: i + 1, rows: d.rows, cols: d.cols }));
}

@Injectable()
export class SeatLayoutsService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async list(q: ListSeatLayoutsQuery): Promise<Paginated<SeatLayoutSummary>> {
    const where: Prisma.SeatLayoutWhereInput = q.q
      ? { name: { contains: q.q, mode: 'insensitive' } }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.seatLayout.findMany({
        where,
        include: summaryInclude,
        orderBy: { name: 'asc' },
        ...pageArgs(q),
      }),
      this.prisma.seatLayout.count({ where }),
    ]);
    return paginated(rows.map(toSeatLayoutSummary), total, q);
  }

  async get(id: string): Promise<SeatLayout> {
    const row = await this.prisma.seatLayout.findUnique({ where: { id }, include: detailInclude });
    if (!row) throw new NotFoundException('No encontramos el plano.');
    return toSeatLayout(row);
  }

  async create(input: SeatLayoutInput): Promise<SeatLayout> {
    const row = await this.prisma.seatLayout.create({
      data: {
        name: input.name,
        decks: { create: deckRows(input) },
        seats: { create: numberSeats(input.seats) },
      },
      include: detailInclude,
    });
    await this.cache.invalidate('layouts');
    const layout = toSeatLayout(row);
    await this.audit.record({
      action: 'CREATED',
      entity: 'seat_layouts',
      entityId: row.id,
      meta: { name: layout.name, capacity: layout.capacity },
    });
    return layout;
  }

  /**
   * Replaces the whole grid: seats are renumbered and the vehicles that use the plan
   * take the new capacity in the same transaction.
   */
  async update(id: string, input: SeatLayoutInput): Promise<SeatLayout> {
    const before = await this.get(id);
    const numbered = numberSeats(input.seats);
    await this.prisma.$transaction([
      this.prisma.layoutSeat.deleteMany({ where: { layoutId: id } }),
      this.prisma.seatLayoutDeck.deleteMany({ where: { layoutId: id } }),
      this.prisma.seatLayout.update({
        where: { id },
        data: {
          name: input.name,
          decks: { create: deckRows(input) },
          seats: { create: numbered },
        },
      }),
      this.prisma.vehicle.updateMany({
        where: { layoutId: id },
        data: { capacity: numbered.length },
      }),
    ]);
    await this.cache.invalidate('layouts');
    const after = await this.get(id);
    await this.audit.record({
      action: 'UPDATED',
      entity: 'seat_layouts',
      entityId: id,
      diff: diffOf(
        { name: before.name, capacity: before.capacity },
        { name: after.name, capacity: after.capacity },
        ['name', 'capacity'],
      ),
      meta: { name: after.name, capacity: after.capacity },
    });
    return after;
  }

  async remove(id: string): Promise<void> {
    const layout = await this.get(id);
    if (layout.vehicleCount > 0) {
      throw new ConflictException(
        layout.vehicleCount === 1
          ? 'No podés borrar el plano: lo usa 1 vehículo. Cambiale el plano primero.'
          : `No podés borrar el plano: lo usan ${layout.vehicleCount} vehículos. Cambiales el plano primero.`,
      );
    }
    await this.prisma.seatLayout.delete({ where: { id } });
    await this.cache.invalidate('layouts');
    await this.audit.record({
      action: 'DELETED',
      entity: 'seat_layouts',
      entityId: id,
      meta: { name: layout.name, capacity: layout.capacity },
    });
  }
}
