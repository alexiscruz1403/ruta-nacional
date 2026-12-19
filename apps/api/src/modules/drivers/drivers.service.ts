import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateDriverInput,
  type Driver,
  type DriverProfileInput,
  type DriversList,
  type ListDriversQuery,
  LICENSE_WARNING_DAYS,
  dateInBuenosAires,
  licenseStatus,
} from '@boleteria/shared';
import { hash } from 'argon2';
import { pageArgs } from '../../common/dto/pagination';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';

type DriverRow = Prisma.UserGetPayload<{ include: { driverProfile: true } }>;

/** `date` columns travel as midnight UTC. */
const toDbDate = (day: string) => new Date(`${day}T00:00:00Z`);
const fromDbDate = (d: Date) => d.toISOString().slice(0, 10);

function addDays(day: string, days: number): string {
  return fromDbDate(new Date(toDbDate(day).getTime() + days * 86_400_000));
}

export function toDriver(u: DriverRow, today: string): Driver {
  const p = u.driverProfile;
  const expiresAt = p ? fromDbDate(p.licenseExpiresAt) : null;
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    docNumber: u.docNumber,
    phone: u.phone,
    active: u.active,
    profile: p
      ? {
          licenseNumber: p.licenseNumber,
          licenseCategory: p.licenseCategory,
          licenseExpiresAt: expiresAt!,
        }
      : null,
    licenseStatus: licenseStatus(expiresAt, today),
  };
}

const LICENSE_TAKEN = 'Ya hay un conductor con ese número de licencia.';
const EMAIL_TAKEN = 'Ya existe un usuario con ese email.';

@Injectable()
export class DriversService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  async list(q: ListDriversQuery): Promise<DriversList> {
    const today = dateInBuenosAires();
    const license: Prisma.UserWhereInput =
      q.license === 'missing'
        ? { driverProfile: { is: null } }
        : q.license === 'expired'
          ? { driverProfile: { is: { licenseExpiresAt: { lt: toDbDate(today) } } } }
          : q.license === 'expiring'
            ? {
                driverProfile: {
                  is: {
                    licenseExpiresAt: {
                      gte: toDbDate(today),
                      lt: toDbDate(addDays(today, LICENSE_WARNING_DAYS)),
                    },
                  },
                },
              }
            : {};
    const where: Prisma.UserWhereInput = {
      role: 'DRIVER',
      ...license,
      ...(q.active === undefined ? {} : { active: q.active }),
      ...(q.q
        ? {
            OR: [
              { fullName: { contains: q.q, mode: 'insensitive' } },
              { email: { contains: q.q, mode: 'insensitive' } },
              { docNumber: { contains: q.q, mode: 'insensitive' } },
              { driverProfile: { is: { licenseNumber: { contains: q.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total, expiredCount] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: { driverProfile: true },
        orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.user.count({ where }),
      this.prisma.user.count({
        where: {
          role: 'DRIVER',
          active: true,
          driverProfile: { is: { licenseExpiresAt: { lt: toDbDate(today) } } },
        },
      }),
    ]);
    return {
      data: rows.map((r) => toDriver(r, today)),
      meta: { page: q.page, limit: q.limit, total },
      expiredCount,
    };
  }

  /** User with the DRIVER role and its license, in one transaction. */
  async create(input: CreateDriverInput): Promise<Driver> {
    const { licenseNumber, licenseCategory, licenseExpiresAt, password, ...user } = input;
    try {
      const row = await this.prisma.user.create({
        data: {
          ...user,
          role: 'DRIVER',
          passwordHash: await hash(password),
          // Created by staff, like the users of the admin panel.
          emailVerifiedAt: new Date(),
          driverProfile: {
            create: {
              licenseNumber,
              licenseCategory,
              licenseExpiresAt: toDbDate(licenseExpiresAt),
            },
          },
        },
        include: { driverProfile: true },
      });
      await this.audit.record({
        action: 'CREATED',
        entity: 'drivers',
        entityId: row.id,
        meta: { fullName: row.fullName, licenseNumber },
      });
      return toDriver(row, dateInBuenosAires());
    } catch (error) {
      if (isUniqueViolation(error)) {
        const taken = await this.prisma.user.findUnique({ where: { email: user.email } });
        throw new ConflictException(taken ? EMAIL_TAKEN : LICENSE_TAKEN);
      }
      throw error;
    }
  }

  async upsertProfile(userId: string, input: DriverProfileInput): Promise<Driver> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('No encontramos el usuario.');
    if (user.role !== 'DRIVER') {
      throw new BadRequestException('Solo los usuarios con rol Conductor tienen licencia.');
    }
    const data = {
      licenseNumber: input.licenseNumber,
      licenseCategory: input.licenseCategory ?? null,
      licenseExpiresAt: toDbDate(input.licenseExpiresAt),
    };
    const previous = await this.prisma.driverProfile.findUnique({ where: { userId } });
    try {
      await this.prisma.driverProfile.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(LICENSE_TAKEN);
      throw error;
    }
    const row = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { driverProfile: true },
    });
    await this.audit.recordChange(
      'drivers',
      userId,
      previous ?? { licenseNumber: null, licenseCategory: null, licenseExpiresAt: null },
      data,
      { fullName: row.fullName, licenseNumber: data.licenseNumber },
    );
    return toDriver(row, dateInBuenosAires());
  }
}
