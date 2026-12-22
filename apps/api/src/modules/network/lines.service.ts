import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateLineInput,
  type LatLngTuple,
  type ReplaceRoutePathInput,
  type RouteLeg,
  type TraceRoutePathInput,
  type TracedRoutePath,
  consecutivePairs,
  legKey,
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
import { CacheService } from '../../common/cache/cache.service';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OsrmService } from './osrm.service';

const routeInclude = {
  line: true,
  stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
  legs: true,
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

type RouteWithStops = Omit<RouteRow, 'line' | 'legs'>;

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
    legs: legsInOrder(r),
  };
}

/** Saved legs whose stops are still consecutive, in stop order. */
function legsInOrder(r: RouteRow): RouteLeg[] {
  const byPair = new Map(r.legs.map((l) => [legKey(l), l]));
  const legs: RouteLeg[] = [];
  for (const { from, to } of consecutivePairs(r.stops)) {
    const leg = byPair.get(legKey({ fromStopId: from.stopId, toStopId: to.stopId }));
    if (leg) {
      legs.push({
        fromStopId: leg.fromStopId,
        toStopId: leg.toStopId,
        points: leg.points as LatLngTuple[],
        source: leg.source,
      });
    }
  }
  return legs;
}

type Coordinate = { toString(): string } | null;
const pointOf = (s: { lat: Coordinate; lng: Coordinate }): LatLngTuple | null =>
  s.lat === null || s.lng === null ? null : [Number(s.lat.toString()), Number(s.lng.toString())];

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
    private readonly osrm: OsrmService,
    private readonly cache: CacheService,
  ) {}

  /** The public and the roles that do not manage the network only see what is active. */
  list(q: ListLinesQuery, onlyActive: boolean): Promise<Paginated<Line>> {
    if (!onlyActive) return this.load(q, false);
    return this.cache.wrap('network', `lines:${JSON.stringify([q.q, q.page, q.limit])}`, () =>
      this.load(q, true),
    );
  }

  private async load(q: ListLinesQuery, onlyActive: boolean): Promise<Paginated<Line>> {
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
      await this.cache.invalidate('network');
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
      await this.cache.invalidate('network');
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
    await this.cache.invalidate('network');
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
      await this.cache.invalidate('network');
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
    await this.cache.invalidate('network');
    await this.audit.recordChange('routes', id, before, input, {
      lineCode: row.line.code,
      direction: row.direction,
    });
    return toRouteDetail(row);
  }

  async deactivateRoute(id: string): Promise<void> {
    const before = await this.findRoute(id);
    await this.prisma.route.update({ where: { id }, data: { active: false } });
    await this.cache.invalidate('network');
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
      // Legs whose stops are no longer next to each other lose their path; the rest keep it.
      const pairs = consecutivePairs(input.stops).map(({ from, to }) => ({
        fromStopId: from.stopId,
        toStopId: to.stopId,
      }));
      await tx.routeLeg.deleteMany({ where: { routeId: id, NOT: { OR: pairs } } });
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
    await this.cache.invalidate('network');
    return this.getRoute(id);
  }

  /** Replaces every leg of the path. Legs left out, or without points, are drawn straight. */
  async replacePath(id: string, input: ReplaceRoutePathInput): Promise<RouteDetail> {
    const route = await this.findRoute(id);
    const pairs = new Set(
      consecutivePairs(route.stops).map(({ from, to }) =>
        legKey({ fromStopId: from.stopId, toStopId: to.stopId }),
      ),
    );
    const wrong = input.legs
      .map((leg, i) => ({ leg, i }))
      .filter(({ leg }) => !pairs.has(legKey(leg)));
    if (wrong.length > 0) {
      throw new BadRequestException({
        message: 'Hay tramos que no unen dos paradas seguidas del recorrido.',
        details: wrong.map(({ i }) => ({
          path: ['legs', i],
          message: 'Estas paradas no van seguidas en el recorrido.',
        })),
      });
    }
    const legs = input.legs.filter((l) => l.points.length > 0);
    await this.prisma.$transaction(async (tx) => {
      await tx.routeLeg.deleteMany({ where: { routeId: id } });
      if (legs.length > 0) {
        await tx.routeLeg.createMany({
          data: legs.map((l) => ({
            routeId: id,
            fromStopId: l.fromStopId,
            toStopId: l.toStopId,
            points: l.points,
            source: l.source,
          })),
        });
      }
      await this.audit.record(
        {
          action: 'PATH_UPDATED',
          entity: 'routes',
          entityId: id,
          diff: { legs: [legsInOrder(route).length, legs.length] },
          meta: { lineCode: route.line.code, direction: route.direction },
        },
        tx,
      );
    });
    return this.getRoute(id);
  }

  /**
   * Computes the road between consecutive stops with OSRM, without saving: the editor shows it
   * and the operator saves it, maybe after adjusting it by hand.
   */
  async tracePath(id: string, input: TraceRoutePathInput): Promise<TracedRoutePath> {
    const route = await this.findRoute(id);
    let pairs = consecutivePairs(route.stops);
    if (input.fromStopId && input.toStopId) {
      pairs = pairs.filter(
        (p) => p.from.stopId === input.fromStopId && p.to.stopId === input.toStopId,
      );
      if (pairs.length === 0) {
        throw new BadRequestException('Estas paradas no van seguidas en el recorrido.');
      }
    }
    const legs: RouteLeg[] = [];
    const skipped: string[] = [];
    // One request at a time: the public OSRM server allows about one per second.
    for (const { from, to } of pairs) {
      const a = pointOf(from.stop);
      const b = pointOf(to.stop);
      if (!a || !b) {
        skipped.push(`${from.stop.name} → ${to.stop.name}`);
        continue;
      }
      const points = await this.osrm.road(a, b);
      legs.push({ fromStopId: from.stopId, toStopId: to.stopId, points, source: 'AUTO' });
    }
    return { legs, skipped };
  }

  private async findRoute(id: string): Promise<RouteRow> {
    const row = await this.prisma.route.findUnique({ where: { id }, include: routeInclude });
    if (!row) throw new NotFoundException('No encontramos el recorrido.');
    return row;
  }
}
