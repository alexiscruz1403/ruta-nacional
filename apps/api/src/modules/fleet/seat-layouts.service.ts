import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type ListSeatLayoutsQuery,
  type Paginated,
  type SeatLayout,
  type SeatLayoutInput,
  type SeatLayoutSummary,
  numberSeats,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const summaryInclude = { _count: { select: { seats: true, vehicles: true } } } as const;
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
    decks: l.decks,
    rows: l.rows,
    cols: l.cols,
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

@Injectable()
export class SeatLayoutsService {
  constructor(private readonly prisma: PrismaService) {}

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
    const { seats, ...data } = input;
    const row = await this.prisma.seatLayout.create({
      data: { ...data, seats: { create: numberSeats(seats) } },
      include: detailInclude,
    });
    return toSeatLayout(row);
  }

  /**
   * Replaces the whole grid: seats are renumbered and the vehicles that use the plan
   * take the new capacity in the same transaction.
   */
  async update(id: string, input: SeatLayoutInput): Promise<SeatLayout> {
    await this.get(id);
    const { seats, ...data } = input;
    const numbered = numberSeats(seats);
    await this.prisma.$transaction([
      this.prisma.layoutSeat.deleteMany({ where: { layoutId: id } }),
      this.prisma.seatLayout.update({
        where: { id },
        data: { ...data, seats: { create: numbered } },
      }),
      this.prisma.vehicle.updateMany({
        where: { layoutId: id },
        data: { capacity: numbered.length },
      }),
    ]);
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const layout = await this.get(id);
    if (layout.vehicleCount > 0) {
      throw new ConflictException(
        `No podés borrar el plano: lo usan ${layout.vehicleCount} vehículo(s). Cambiales el plano primero.`,
      );
    }
    await this.prisma.seatLayout.delete({ where: { id } });
  }
}
