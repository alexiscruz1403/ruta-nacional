import { Injectable } from '@nestjs/common';
import {
  type AuditAction,
  type AuditDiff,
  type AuditEntity,
  type AuditLogEntry,
  type AuditMeta,
  type ListAuditLogsQuery,
  type Paginated,
  addDays,
  diffOf,
  zonedToUtc,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { currentActor } from './audit-context';

export interface AuditInput {
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string | null;
  diff?: AuditDiff | null;
  meta?: AuditMeta | null;
}

type Db = Prisma.TransactionClient | PrismaService;

const userSelect = { select: { id: true, fullName: true, role: true } } as const;

type Row = Prisma.AuditLogGetPayload<{ include: { user: typeof userSelect } }>;

function toEntry(r: Row): AuditLogEntry {
  return {
    id: r.id,
    action: r.action as AuditAction,
    entity: r.entity as AuditEntity,
    entityId: r.entityId,
    diff: (r.diff as AuditDiff | null) ?? null,
    meta: (r.meta as AuditMeta | null) ?? null,
    user: r.user,
    createdAt: r.createdAt.toISOString(),
  };
}

/** Audit log of administrative actions (SPEC §5, audit_logs; RNF12). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes one entry for the user of the current request (none in jobs and webhooks). Pass the
   * transaction client when the action runs in one, so both commit or roll back together.
   */
  async record(input: AuditInput, db: Db = this.prisma): Promise<void> {
    const actor = currentActor();
    await db.auditLog.create({
      data: {
        userId: actor.userId,
        ip: actor.ip,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        diff: (input.diff ?? undefined) as Prisma.InputJsonValue | undefined,
        meta: (input.meta ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /**
   * Records an update as UPDATED with the changed fields, or as ACTIVATED / DEACTIVATED when the
   * only change is `active`. Nothing is written when nothing changed. `fields` defaults to the
   * keys of the input; leave secrets out.
   */
  async recordChange(
    entity: AuditEntity,
    entityId: string | null,
    before: object,
    input: object,
    meta: AuditMeta | null,
    options: { fields?: readonly string[]; db?: Db } = {},
  ): Promise<void> {
    // Inputs carry numbers where the row has decimals: diffOf compares them by value.
    const row = before as Record<string, unknown>;
    const fields = options.fields ?? Object.keys(input);
    const diff = diffOf(row, input as Record<string, unknown>, fields);
    if (!diff) return;
    const keys = Object.keys(diff);
    const action: AuditAction =
      keys.length === 1 && keys[0] === 'active'
        ? diff.active![1]
          ? 'ACTIVATED'
          : 'DEACTIVATED'
        : 'UPDATED';
    await this.record({ action, entity, entityId, diff, meta }, options.db);
  }

  async list(q: ListAuditLogsQuery): Promise<Paginated<AuditLogEntry>> {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.action ? { action: q.action } : {}),
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { gte: zonedToUtc(q.from, '00:00') } : {}),
              ...(q.to ? { lt: zonedToUtc(addDays(q.to, 1), '00:00') } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        include: { user: userSelect },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(q),
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginated(rows.map(toEntry), total, q);
  }

  /** History of one entity, oldest first (detail screens). */
  async history(entity: AuditEntity, entityId: string): Promise<AuditLogEntry[]> {
    const rows = await this.prisma.auditLog.findMany({
      where: { entity, entityId },
      include: { user: userSelect },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return rows.map(toEntry);
  }
}
