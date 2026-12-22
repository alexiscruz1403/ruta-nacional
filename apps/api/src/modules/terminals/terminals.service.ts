import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateTerminalInput,
  type ListTerminalsQuery,
  type Paginated,
  type Terminal,
  type UpdateTerminalInput,
} from '@boleteria/shared';
import { CacheService } from '../../common/cache/cache.service';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type TerminalRow = Prisma.TerminalGetPayload<{ include: { branch: true } }>;

/** Fields a terminal shares with its stop: the stop is edited only through the terminal. */
function stopData(t: {
  name: string;
  city: string;
  province: string;
  address: string | null;
  lat: Prisma.Decimal | null;
  lng: Prisma.Decimal | null;
  active: boolean;
}) {
  return {
    name: t.name,
    city: t.city,
    province: t.province,
    address: t.address,
    lat: t.lat,
    lng: t.lng,
    active: t.active,
  };
}

export function toTerminal(t: TerminalRow): Terminal {
  return {
    id: t.id,
    name: t.name,
    city: t.city,
    province: t.province,
    address: t.address,
    branchId: t.branchId,
    branchName: t.branch?.name ?? null,
    lat: t.lat?.toString() ?? null,
    lng: t.lng?.toString() ?? null,
    active: t.active,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

@Injectable()
export class TerminalsService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    // A terminal is also a stop: its writes change the public network.
    private readonly cache: CacheService,
  ) {}

  /** `onlyActive` is forced for the public and for roles that do not manage terminals. */
  async list(q: ListTerminalsQuery, onlyActive: boolean): Promise<Paginated<Terminal>> {
    const active = onlyActive ? true : q.active;
    const where: Prisma.TerminalWhereInput = {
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
      this.prisma.terminal.findMany({
        where,
        include: { branch: true },
        orderBy: [{ active: 'desc' }, { city: 'asc' }, { name: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.terminal.count({ where }),
    ]);
    return paginated(rows.map(toTerminal), total, q);
  }

  /** Every terminal is also a stop: both are created in the same transaction. */
  async create(input: CreateTerminalInput): Promise<Terminal> {
    await this.assertBranch(input.branchId);
    const row = await this.prisma.$transaction(async (tx) => {
      const terminal = await tx.terminal.create({ data: input, include: { branch: true } });
      await tx.stop.create({ data: { ...stopData(terminal), terminalId: terminal.id } });
      await this.audit.record(
        {
          action: 'CREATED',
          entity: 'terminals',
          entityId: terminal.id,
          meta: { name: terminal.name },
        },
        tx,
      );
      return terminal;
    });
    await this.cache.invalidate('network');
    return toTerminal(row);
  }

  /** Changes reach the terminal's stop (name, place, coordinates and status). */
  async update(id: string, input: UpdateTerminalInput): Promise<Terminal> {
    const before = await this.find(id);
    await this.assertBranch(input.branchId);
    if (input.active === false) await this.assertNotInRoutes(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const terminal = await tx.terminal.update({
        where: { id },
        data: input,
        include: { branch: true },
      });
      await this.syncStop(tx, terminal);
      await this.audit.recordChange(
        'terminals',
        id,
        before,
        input,
        { name: terminal.name },
        { db: tx },
      );
      return terminal;
    });
    await this.cache.invalidate('network');
    return toTerminal(row);
  }

  /** Soft delete of the terminal and its stop, unless the stop is in an active route. */
  async deactivate(id: string): Promise<void> {
    const before = await this.find(id);
    await this.assertNotInRoutes(id);
    await this.prisma.$transaction(async (tx) => {
      const terminal = await tx.terminal.update({ where: { id }, data: { active: false } });
      await this.syncStop(tx, terminal);
      await this.audit.recordChange(
        'terminals',
        id,
        before,
        { active: false },
        { name: terminal.name },
        { db: tx },
      );
    });
    await this.cache.invalidate('network');
  }

  private async syncStop(
    tx: Prisma.TransactionClient,
    terminal: Parameters<typeof stopData>[0] & { id: string },
  ): Promise<void> {
    const data = stopData(terminal);
    await tx.stop.upsert({
      where: { terminalId: terminal.id },
      create: { ...data, terminalId: terminal.id },
      update: data,
    });
  }

  private async assertNotInRoutes(id: string): Promise<void> {
    const inRoutes = await this.prisma.routeStop.count({
      where: { stop: { terminalId: id }, route: { active: true } },
    });
    if (inRoutes > 0) {
      throw new ConflictException(
        'No podés dar de baja la terminal: su parada está en recorridos activos. Sacala de esos recorridos primero.',
      );
    }
  }

  private async find(id: string) {
    const terminal = await this.prisma.terminal.findUnique({ where: { id } });
    if (!terminal) throw new NotFoundException('No encontramos la terminal.');
    return terminal;
  }

  private async assertBranch(branchId: string | null | undefined): Promise<void> {
    if (!branchId) return;
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch?.active)
      throw new BadRequestException('La sucursal elegida no existe o está inactiva.');
  }
}
