import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type CreateStopInput,
  type ListStopsQuery,
  type Paginated,
  type Stop,
  type UpdateStopInput,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const include = {
  terminal: true,
  _count: { select: { routeStops: { where: { route: { active: true } } } } },
} as const satisfies Prisma.StopInclude;
type StopRow = Prisma.StopGetPayload<{ include: typeof include }>;

export function toStop(s: StopRow): Stop {
  return {
    id: s.id,
    name: s.name,
    city: s.city,
    province: s.province,
    address: s.address,
    terminalId: s.terminalId,
    terminalName: s.terminal?.name ?? null,
    lat: s.lat?.toString() ?? null,
    lng: s.lng?.toString() ?? null,
    active: s.active,
    routeCount: s._count.routeStops,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

@Injectable()
export class StopsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `onlyActive` is forced for the public and for roles that do not manage the network. */
  async list(q: ListStopsQuery, onlyActive: boolean): Promise<Paginated<Stop>> {
    const active = onlyActive ? true : q.active;
    // ILIKE '%q%' is served by the trigram indexes on name and city.
    const where: Prisma.StopWhereInput = {
      ...(active === undefined ? {} : { active }),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { city: { contains: q.q, mode: 'insensitive' } },
              { province: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.stop.findMany({
        where,
        include,
        orderBy: [{ active: 'desc' }, { city: 'asc' }, { name: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.stop.count({ where }),
    ]);
    return paginated(rows.map(toStop), total, q);
  }

  async create(input: CreateStopInput): Promise<Stop> {
    const row = await this.prisma.stop.create({ data: input, include });
    return toStop(row);
  }

  async update(id: string, input: UpdateStopInput): Promise<Stop> {
    const current = await this.find(id);
    this.assertNotTerminal(current);
    if (input.active === false && current._count.routeStops > 0) throw this.inUse(current);
    const row = await this.prisma.stop.update({ where: { id }, data: input, include });
    return toStop(row);
  }

  /** Soft delete. A stop of an active route cannot be retired. */
  async deactivate(id: string): Promise<void> {
    const stop = await this.find(id);
    this.assertNotTerminal(stop);
    if (stop._count.routeStops > 0) throw this.inUse(stop);
    await this.prisma.stop.update({ where: { id }, data: { active: false } });
  }

  private inUse(stop: StopRow): ConflictException {
    return new ConflictException(
      stop._count.routeStops === 1
        ? 'No podés dar de baja la parada: está en 1 recorrido activo. Sacala de ese recorrido primero.'
        : `No podés dar de baja la parada: está en ${stop._count.routeStops} recorridos activos. Sacala de esos recorridos primero.`,
    );
  }

  private async find(id: string): Promise<StopRow> {
    const stop = await this.prisma.stop.findUnique({ where: { id }, include });
    if (!stop) throw new NotFoundException('No encontramos la parada.');
    return stop;
  }

  /** A terminal's stop follows its terminal: it is edited and retired from Terminales. */
  private assertNotTerminal(stop: StopRow): void {
    if (stop.terminalId) {
      throw new ConflictException('Esta parada es una terminal: se edita desde Terminales.');
    }
  }
}
