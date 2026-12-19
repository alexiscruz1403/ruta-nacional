import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateVehicleInput,
  type ListVehiclesQuery,
  type Paginated,
  type UpdateVehicleInput,
  type Vehicle,
} from '@boleteria/shared';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { FilesService } from '../files/files.service';
import { AuditService } from '../audit/audit.service';

const include = { layout: true, photo: true } as const;
type VehicleRow = Prisma.VehicleGetPayload<{ include: typeof include }>;

const PLATE_TAKEN = 'Ya existe un vehículo con esa patente.';

@Injectable()
export class VehiclesService {
  private readonly logger = new Logger(VehiclesService.name);

  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async list(q: ListVehiclesQuery): Promise<Paginated<Vehicle>> {
    const where: Prisma.VehicleWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.layoutId ? { layoutId: q.layoutId } : {}),
      ...(q.q
        ? {
            OR: [
              { plate: { contains: q.q.replace(/[\s-]/g, ''), mode: 'insensitive' } },
              { internalNumber: { contains: q.q, mode: 'insensitive' } },
              { brand: { contains: q.q, mode: 'insensitive' } },
              { model: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.vehicle.findMany({
        where,
        include,
        orderBy: [{ status: 'asc' }, { internalNumber: 'asc' }, { plate: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.vehicle.count({ where }),
    ]);
    return paginated(
      rows.map((r) => this.toVehicle(r)),
      total,
      q,
    );
  }

  async get(id: string): Promise<Vehicle> {
    return this.toVehicle(await this.find(id));
  }

  async create(input: CreateVehicleInput): Promise<Vehicle> {
    const capacity = await this.capacityOf(input.layoutId);
    if (input.photoFileId) await this.files.requireUploaded(input.photoFileId, 'VEHICLE_PHOTO');
    try {
      const row = await this.prisma.vehicle.create({ data: { ...input, capacity }, include });
      await this.audit.record({
        action: 'CREATED',
        entity: 'vehicles',
        entityId: row.id,
        meta: { plate: row.plate, internalNumber: row.internalNumber },
      });
      return this.toVehicle(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(PLATE_TAKEN);
      throw error;
    }
  }

  async update(id: string, input: UpdateVehicleInput): Promise<Vehicle> {
    const current = await this.find(id);
    const capacity = input.layoutId ? await this.capacityOf(input.layoutId) : undefined;
    if (input.photoFileId) await this.files.requireUploaded(input.photoFileId, 'VEHICLE_PHOTO');
    try {
      const row = await this.prisma.vehicle.update({
        where: { id },
        data: { ...input, ...(capacity === undefined ? {} : { capacity }) },
        include,
      });
      await this.removeReplacedPhoto(current.photoFileId, input.photoFileId);
      await this.audit.recordChange(
        'vehicles',
        id,
        current,
        { ...input, ...(capacity === undefined ? {} : { capacity }) },
        { plate: row.plate, internalNumber: row.internalNumber },
      );
      return this.toVehicle(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(PLATE_TAKEN);
      throw error;
    }
  }

  /** Vehicles are never hard deleted: trips will point to them. */
  async deactivate(id: string): Promise<void> {
    const current = await this.find(id);
    await this.prisma.vehicle.update({ where: { id }, data: { status: 'INACTIVE' } });
    await this.audit.recordChange(
      'vehicles',
      id,
      current,
      { status: 'INACTIVE' as const },
      { plate: current.plate, internalNumber: current.internalNumber },
    );
  }

  private async capacityOf(layoutId: string): Promise<number> {
    const capacity = await this.prisma.layoutSeat.count({ where: { layoutId } });
    if (capacity === 0) {
      throw new BadRequestException({
        message: 'El plano elegido no existe o no tiene asientos.',
        details: [
          { path: ['layoutId'], message: 'El plano elegido no existe o no tiene asientos.' },
        ],
      });
    }
    return capacity;
  }

  private async removeReplacedPhoto(
    oldId: string | null,
    newId: string | null | undefined,
  ): Promise<void> {
    if (!oldId || newId === undefined || newId === oldId) return;
    await this.files.remove(oldId).catch((error: unknown) => {
      this.logger.warn(`Could not delete the previous vehicle photo ${oldId}: ${String(error)}`);
    });
  }

  private async find(id: string): Promise<VehicleRow> {
    const row = await this.prisma.vehicle.findUnique({ where: { id }, include });
    if (!row) throw new NotFoundException('No encontramos el vehículo.');
    return row;
  }

  private toVehicle(v: VehicleRow): Vehicle {
    return {
      id: v.id,
      plate: v.plate,
      internalNumber: v.internalNumber,
      brand: v.brand,
      model: v.model,
      year: v.year,
      layoutId: v.layoutId,
      layoutName: v.layout.name,
      capacity: v.capacity,
      status: v.status,
      photoFileId: v.photoFileId,
      photoUrl: v.photo ? this.files.publicUrl(v.photo) : null,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    };
  }
}
