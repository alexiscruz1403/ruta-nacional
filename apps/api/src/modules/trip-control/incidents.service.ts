import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  type CreateIncidentInput,
  type Incident,
  type IncidentEvent,
  type IncidentList,
  type ListIncidentsQuery,
  RT,
} from '@boleteria/shared';
import { type RequestUser } from '../../common/auth/auth-user';
import { pageArgs } from '../../common/dto/pagination';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FilesService } from '../files/files.service';
import { StorageService } from '../storage/storage.service';
import { TripControlService } from './trip-control.service';
import { AuditService } from '../audit/audit.service';
import { eventTime } from './event-time';

const incidentInclude = {
  trip: {
    include: {
      route: {
        include: {
          line: true,
          stops: { orderBy: { stopOrder: 'asc' }, include: { stop: true } },
        },
      },
    },
  },
  reportedBy: { select: { id: true, fullName: true } },
  resolvedBy: { select: { id: true, fullName: true } },
  routeStop: { include: { stop: true } },
  attachments: { include: { file: true } },
} as const satisfies Prisma.IncidentInclude;
type IncidentRow = Prisma.IncidentGetPayload<{ include: typeof incidentInclude }>;

const NOT_FOUND = 'No encontramos la incidencia.';

/** Incidents and delays of a trip (RF31), with photos in private R2 and the "Resolver" action. */
@Injectable()
export class IncidentsService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly control: TripControlService,
    private readonly files: FilesService,
    private readonly storage: StorageService,
    private readonly events: EventEmitter2,
  ) {}

  async forTrip(tripId: string, user: RequestUser): Promise<Incident[]> {
    await this.control.load(this.prisma, tripId, user);
    const rows = await this.prisma.incident.findMany({
      where: { tripId },
      include: incidentInclude,
      orderBy: { createdAt: 'desc' },
    });
    return Promise.all(rows.map((r) => this.toIncident(r)));
  }

  async create(tripId: string, user: RequestUser, input: CreateIncidentInput): Promise<Incident> {
    const trip = await this.control.load(this.prisma, tripId, user);
    const createdAt = eventTime(input.occurredAt, trip);
    if (trip.status === 'CANCELLED') {
      throw new ConflictException('El viaje está cancelado: no se pueden reportar incidencias.');
    }
    if (input.routeStopId && !trip.route.stops.some((s) => s.id === input.routeStopId)) {
      throw new BadRequestException({
        message: 'Esa parada no es del recorrido.',
        details: [{ path: ['routeStopId'], message: 'Elegí una parada del recorrido.' }],
      });
    }
    const fileIds = [...new Set(input.fileIds)];
    for (const fileId of fileIds) {
      const file = await this.files.requireUploaded(fileId, 'INCIDENT_PHOTO');
      if (file.uploadedById !== user.id) {
        throw new BadRequestException('El archivo no existe o todavía no terminó de subirse.');
      }
    }
    if (fileIds.length) {
      const used = await this.prisma.incidentAttachment.count({
        where: { fileId: { in: fileIds } },
      });
      if (used) throw new BadRequestException('Esa foto ya está en otra incidencia.');
    }
    const row = await this.prisma.incident.create({
      data: {
        tripId,
        reportedById: user.id,
        createdAt,
        type: input.type,
        description: input.description,
        delayMinutes: input.delayMinutes ?? null,
        routeStopId: input.routeStopId ?? null,
        attachments: { create: fileIds.map((fileId) => ({ fileId })) },
      },
      include: incidentInclude,
    });
    this.emit(row);
    return this.toIncident(row);
  }

  async list(q: ListIncidentsQuery): Promise<IncidentList> {
    const where: Prisma.IncidentWhereInput =
      q.status === 'open'
        ? { resolvedAt: null }
        : q.status === 'resolved'
          ? { resolvedAt: { not: null } }
          : {};
    const [rows, total, openCount] = await this.prisma.$transaction([
      this.prisma.incident.findMany({
        where,
        include: incidentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.incident.count({ where }),
      this.prisma.incident.count({ where: { resolvedAt: null } }),
    ]);
    return {
      data: await Promise.all(rows.map((r) => this.toIncident(r))),
      meta: { page: q.page, limit: q.limit, total },
      openCount,
    };
  }

  /** Idempotent: resolving a resolved incident returns it as it is. */
  async resolve(id: string, user: RequestUser): Promise<Incident> {
    const { count } = await this.prisma.incident.updateMany({
      where: { id, resolvedAt: null },
      data: { resolvedAt: new Date(), resolvedById: user.id },
    });
    const row = await this.prisma.incident.findUnique({ where: { id }, include: incidentInclude });
    if (!row) throw new NotFoundException(NOT_FOUND);
    if (count > 0) {
      const stops = row.trip.route.stops;
      await this.audit.record({
        action: 'RESOLVED',
        entity: 'incidents',
        entityId: row.id,
        meta: {
          type: row.type,
          tripId: row.tripId,
          lineCode: row.trip.route.line.code,
          departureAt: row.trip.departureAt.toISOString(),
          origin: stops[0]?.stop.city ?? null,
          destination: stops.at(-1)?.stop.city ?? null,
        },
      });
    }
    this.emit(row);
    return this.toIncident(row);
  }

  private emit(row: IncidentRow): void {
    const event: IncidentEvent = { tripId: row.tripId, incidentId: row.id };
    this.events.emit(RT.incidentCreated, event);
  }

  private async toIncident(r: IncidentRow): Promise<Incident> {
    const stops = r.trip.route.stops;
    return {
      id: r.id,
      type: r.type,
      description: r.description,
      delayMinutes: r.delayMinutes,
      stop: r.routeStop ? { routeStopId: r.routeStop.id, name: r.routeStop.stop.name } : null,
      reportedBy: r.reportedBy,
      createdAt: r.createdAt.toISOString(),
      resolvedAt: r.resolvedAt?.toISOString() ?? null,
      resolvedBy: r.resolvedBy,
      photos: await Promise.all(
        r.attachments
          .filter((a) => a.file.status === 'UPLOADED')
          .map(async (a) => ({
            fileId: a.fileId,
            url: this.storage.isConfigured ? await this.storage.presignDownload(a.file.key) : null,
          })),
      ),
      trip: {
        id: r.trip.id,
        lineCode: r.trip.route.line.code,
        departureAt: r.trip.departureAt.toISOString(),
        origin: stops[0]?.stop.name ?? null,
        destination: stops.at(-1)?.stop.name ?? null,
      },
    };
  }
}
