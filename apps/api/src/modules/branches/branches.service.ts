import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Branch,
  type CreateBranchInput,
  type ListBranchesQuery,
  type Paginated,
  type UpdateBranchInput,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Branch as BranchRow, type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

export function toBranch(b: BranchRow): Branch {
  return {
    id: b.id,
    name: b.name,
    city: b.city,
    address: b.address,
    phone: b.phone,
    active: b.active,
    createdAt: b.createdAt.toISOString(),
    updatedAt: b.updatedAt.toISOString(),
  };
}

@Injectable()
export class BranchesService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  async list(q: ListBranchesQuery): Promise<Paginated<Branch>> {
    const where: Prisma.BranchWhereInput = {
      ...(q.active === undefined ? {} : { active: q.active }),
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: 'insensitive' } },
              { city: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        orderBy: [{ active: 'desc' }, { name: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.branch.count({ where }),
    ]);
    return paginated(rows.map(toBranch), total, q);
  }

  async get(id: string): Promise<Branch> {
    return toBranch(await this.find(id));
  }

  async create(input: CreateBranchInput): Promise<Branch> {
    const row = await this.prisma.branch.create({ data: input });
    await this.audit.record({
      action: 'CREATED',
      entity: 'branches',
      entityId: row.id,
      meta: { name: row.name },
    });
    return toBranch(row);
  }

  async update(id: string, input: UpdateBranchInput): Promise<Branch> {
    const before = await this.find(id);
    if (input.active === false) await this.assertNoActiveSellers(id);
    const row = await this.prisma.branch.update({ where: { id }, data: input });
    await this.audit.recordChange('branches', id, before, input, { name: row.name });
    return toBranch(row);
  }

  /** Soft delete (SPEC §12: `active` for logical deletion). */
  async deactivate(id: string): Promise<void> {
    const before = await this.find(id);
    await this.assertNoActiveSellers(id);
    await this.prisma.branch.update({ where: { id }, data: { active: false } });
    await this.audit.recordChange('branches', id, before, { active: false }, { name: before.name });
  }

  private async assertNoActiveSellers(branchId: string): Promise<void> {
    const sellers = await this.prisma.user.count({
      where: { branchId, role: 'SELLER', active: true },
    });
    if (sellers > 0) {
      throw new ConflictException(
        `La sucursal tiene ${sellers} ${sellers === 1 ? 'vendedor activo' : 'vendedores activos'}. Pasalos a otra sucursal o desactivalos primero.`,
      );
    }
  }

  private async find(id: string): Promise<BranchRow> {
    const branch = await this.prisma.branch.findUnique({ where: { id } });
    if (!branch) throw new NotFoundException('No encontramos la sucursal.');
    return branch;
  }
}
