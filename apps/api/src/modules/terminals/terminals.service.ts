import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type CreateTerminalInput,
  type ListTerminalsQuery,
  type Paginated,
  type Terminal,
  type UpdateTerminalInput,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

type TerminalRow = Prisma.TerminalGetPayload<{ include: { branch: true } }>;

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
  constructor(private readonly prisma: PrismaService) {}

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

  async create(input: CreateTerminalInput): Promise<Terminal> {
    await this.assertBranch(input.branchId);
    const row = await this.prisma.terminal.create({ data: input, include: { branch: true } });
    return toTerminal(row);
  }

  async update(id: string, input: UpdateTerminalInput): Promise<Terminal> {
    await this.find(id);
    await this.assertBranch(input.branchId);
    const row = await this.prisma.terminal.update({
      where: { id },
      data: input,
      include: { branch: true },
    });
    return toTerminal(row);
  }

  /** Soft delete: stops keep pointing to it (stage 2). */
  async deactivate(id: string): Promise<void> {
    await this.find(id);
    await this.prisma.terminal.update({ where: { id }, data: { active: false } });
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
