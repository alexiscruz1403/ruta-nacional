import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateLineInput,
  type CreateRouteInput,
  type Line,
  type ListLinesQuery,
  type Paginated,
  ROUTE_DIRECTION_LABELS,
  type ReplaceRouteStopsInput,
  type RouteDetail,
  type RouteSummary,
  type UpdateLineInput,
  type UpdateRouteInput,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

const routeInclude = {
  line: true,
  stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
} as const satisfies Prisma.RouteInclude;
type RouteRow = Prisma.RouteGetPayload<{ include: typeof routeInclude }>;

const lineInclude = (onlyActiveRoutes: boolean) =>
  ({
    routes: {
      where: onlyActiveRoutes ? { active: true } : {},
      orderBy: { direction: 'asc' },
      include: { stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } } },
    },
  }) as const satisfies Prisma.LineInclude;
type LineRow = Prisma.LineGetPayload<{ include: ReturnType<typeof lineInclude> }>;

type RouteWithStops = Omit<RouteRow, 'line'>;

export function toRouteSummary(r: RouteWithStops): RouteSummary {
  const first = r.stops[0];
  const last = r.stops.at(-1);
  return {
    id: r.id,
    lineId: r.lineId,
    name: r.name,
    direction: r.direction,
    active: r.active,
    stopCount: r.stops.length,
    origin: first?.stop.city ?? null,
    destination: last && last !== first ? last.stop.city : null,
    durationMinutes: last && last !== first ? last.minutesFromStart : null,
  };
}

export function toRouteDetail(r: RouteRow): RouteDetail {
  return {
    ...toRouteSummary(r),
    lineCode: r.line.code,
    lineName: r.line.name,
    stops: r.stops.map((rs) => ({
      id: rs.id,
      stopId: rs.stopId,
      stopName: rs.stop.name,
      city: rs.stop.city,
      province: rs.stop.province,
      isTerminal: rs.stop.terminalId !== null,
      lat: rs.stop.lat?.toString() ?? null,
      lng: rs.stop.lng?.toString() ?? null,
      stopOrder: rs.stopOrder,
      minutesFromStart: rs.minutesFromStart,
      dwellMinutes: rs.dwellMinutes,
      fareFromStart: rs.fareFromStart.toFixed(2),
      boardingAllowed: rs.boardingAllowed,
      alightingAllowed: rs.alightingAllowed,
    })),
  };
}

function toLine(l: LineRow): Line {
  return {
    id: l.id,
    code: l.code,
    name: l.name,
    active: l.active,
    routes: l.routes.map(toRouteSummary),
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

const CODE_TAKEN = 'Ya existe una línea con ese código.';

@Injectable()
export class LinesService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  /** The public and the roles that do not manage the network only see what is active. */
  async list(q: ListLinesQuery, onlyActive: boolean): Promise<Paginated<Line>> {
    const active = onlyActive ? true : q.active;
    const where: Prisma.LineWhereInput = {
      ...(active === undefined ? {} : { active }),
      ...(q.q
        ? {
            OR: [
              { code: { contains: q.q, mode: 'insensitive' } },
              { name: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.line.findMany({
        where,
        include: lineInclude(onlyActive),
        orderBy: [{ active: 'desc' }, { code: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.line.count({ where }),
    ]);
    return paginated(rows.map(toLine), total, q);
  }

  async get(id: string): Promise<Line> {
    const row = await this.prisma.line.findUnique({ where: { id }, include: lineInclude(false) });
    if (!row) throw new NotFoundException('No encontramos la línea.');
    return toLine(row);
  }

  async create(input: CreateLineInput): Promise<Line> {
    try {
      const row = await this.prisma.line.create({ data: input, include: lineInclude(false) });
      await this.audit.record({
        action: 'CREATED',
        entity: 'lines',
        entityId: row.id,
        meta: { code: row.code, name: row.name },
      });
      return toLine(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(CODE_TAKEN);
      throw error;
    }
  }

  async update(id: string, input: UpdateLineInput): Promise<Line> {
    const before = await this.get(id);
    try {
      const row = await this.prisma.line.update({
        where: { id },
        data: input,
        include: lineInclude(false),
      });
      await this.audit.recordChange('lines', id, before, input, { code: row.code, name: row.name });
      return toLine(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(CODE_TAKEN);
      throw error;
    }
  }

  /** Soft delete: schedules and trips will point to the line. */
  async deactivate(id: string): Promise<void> {
    const before = await this.get(id);
    await this.prisma.line.update({ where: { id }, data: { active: false } });
    await this.audit.recordChange(
      'lines',
      id,
      before,
      { active: false },
      {
        code: before.code,
        name: before.name,
      },
    );
  }

  async createRoute(lineId: string, input: CreateRouteInput): Promise<RouteDetail> {
    await this.get(lineId);
    try {
      const row = await this.prisma.route.create({
        data: { ...input, lineId },
        include: routeInclude,
      });
      await this.audit.record({
        action: 'CREATED',
        entity: 'routes',
        entityId: row.id,
        meta: { lineCode: row.line.code, direction: row.direction },
      });
      return toRouteDetail(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          `La línea ya tiene un recorrido de ${ROUTE_DIRECTION_LABELS[input.direction].toLowerCase()}.`,
        );
      }
      throw error;
    }
  }

  async getRoute(id: string): Promise<RouteDetail> {
    return toRouteDetail(await this.findRoute(id));
  }

  async updateRoute(id: string, input: UpdateRouteInput): Promise<RouteDetail> {
    const before = await this.findRoute(id);
    const row = await this.prisma.route.update({
      where: { id },
      data: input,
      include: routeInclude,
    });
    await this.audit.recordChange('routes', id, before, input, {
      lineCode: row.line.code,
      direction: row.direction,
    });
    return toRouteDetail(row);
  }

  async deactivateRoute(id: string): Promise<void> {
    const before = await this.findRoute(id);
    await this.prisma.route.update({ where: { id }, data: { active: false } });
    await this.audit.recordChange(
      'routes',
      id,
      before,
      { active: false },
      {
        lineCode: before.line.code,
        direction: before.direction,
      },
    );
  }

  /**
   * Replaces the ordered stops in one transaction. Rows are matched by stop so their ids
   * survive a reorder (trip events will point to them); the unique (route, order) is
   * deferred, so swapping two orders only has to hold at commit.
   */
  async replaceStops(id: string, input: ReplaceRouteStopsInput): Promise<RouteDetail> {
    const route = await this.findRoute(id);
    const stopIds = input.stops.map((s) => s.stopId);
    const found = await this.prisma.stop.findMany({
      where: { id: { in: stopIds }, active: true },
      select: { id: true },
    });
    const valid = new Set(found.map((s) => s.id));
    const missing = input.stops.map((s, i) => ({ s, i })).filter(({ s }) => !valid.has(s.stopId));
    if (missing.length > 0) {
      throw new BadRequestException({
        message: 'Hay paradas que no existen o están dadas de baja.',
        details: missing.map(({ i }) => ({
          path: ['stops', i, 'stopId'],
          message: 'La parada no existe o está dada de baja.',
        })),
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.routeStop.deleteMany({ where: { routeId: id, stopId: { notIn: stopIds } } });
      for (const [i, s] of input.stops.entries()) {
        const data = {
          stopOrder: i + 1,
          minutesFromStart: s.minutesFromStart,
          dwellMinutes: s.dwellMinutes,
          fareFromStart: s.fareFromStart.toFixed(2),
          boardingAllowed: s.boardingAllowed,
          alightingAllowed: s.alightingAllowed,
        };
        await tx.routeStop.upsert({
          where: { routeId_stopId: { routeId: id, stopId: s.stopId } },
          create: { routeId: id, stopId: s.stopId, ...data },
          update: data,
        });
      }
      await this.audit.record(
        {
          action: 'STOPS_REPLACED',
          entity: 'routes',
          entityId: id,
          diff: {
            stops: [route.stops.length, input.stops.length],
          },
          meta: { lineCode: route.line.code, direction: route.direction },
        },
        tx,
      );
    });
    return this.getRoute(id);
  }

  private async findRoute(id: string): Promise<RouteRow> {
    const row = await this.prisma.route.findUnique({ where: { id }, include: routeInclude });
    if (!row) throw new NotFoundException('No encontramos el recorrido.');
    return row;
  }
}
