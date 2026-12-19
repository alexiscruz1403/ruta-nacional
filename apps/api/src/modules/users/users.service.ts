import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type CreateUserInput,
  type ListUsersQuery,
  type Paginated,
  type Role,
  type UpdateUserInput,
  type User,
  diffOf,
} from '@boleteria/shared';
import { hash } from 'argon2';
import { pageArgs, paginated } from '../../common/dto/pagination';
import { isUniqueViolation } from '../../common/prisma/errors';
import { type Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { AuditService } from '../audit/audit.service';

type UserRow = Prisma.UserGetPayload<{ include: { branch: true } }>;

/** Fields of a user that the audit log compares (never the password hash). */
const USER_AUDIT_FIELDS = [
  'fullName',
  'email',
  'role',
  'branchId',
  'phone',
  'docNumber',
  'active',
] as const;

export function toUser(u: UserRow): User {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    branchId: u.branchId,
    branchName: u.branch?.name ?? null,
    docNumber: u.docNumber,
    phone: u.phone,
    active: u.active,
    emailVerified: u.emailVerifiedAt !== null,
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  };
}

const EMAIL_TAKEN = 'Ya existe un usuario con ese email.';

/** Pure rule shared by create and update: a seller always works in a branch. */
export function assertSellerBranch(role: Role, branchId: string | null | undefined): void {
  if (role === 'SELLER' && !branchId) {
    throw new BadRequestException({
      message: 'Elegí la sucursal del vendedor.',
      details: [{ path: ['branchId'], message: 'Elegí la sucursal del vendedor.' }],
    });
  }
}

@Injectable()
export class UsersService {
  constructor(
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  async list(q: ListUsersQuery): Promise<Paginated<User>> {
    const where: Prisma.UserWhereInput = {
      ...(q.role ? { role: q.role } : {}),
      ...(q.active === undefined ? {} : { active: q.active }),
      ...(q.q
        ? {
            OR: [
              { fullName: { contains: q.q, mode: 'insensitive' } },
              { email: { contains: q.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        include: { branch: true },
        orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.user.count({ where }),
    ]);
    return paginated(rows.map(toUser), total, q);
  }

  async get(id: string): Promise<User> {
    return toUser(await this.find(id));
  }

  /** Accounts created by an admin count as verified: the admin vouches for the email. */
  async create(input: CreateUserInput): Promise<User> {
    assertSellerBranch(input.role, input.branchId);
    await this.assertBranch(input.branchId);
    const { password, ...data } = input;
    try {
      const row = await this.prisma.user.create({
        data: { ...data, passwordHash: await hash(password), emailVerifiedAt: new Date() },
        include: { branch: true },
      });
      await this.audit.record({
        action: 'CREATED',
        entity: 'users',
        entityId: row.id,
        meta: { fullName: row.fullName, email: row.email, role: row.role },
      });
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_TAKEN);
      throw error;
    }
  }

  async update(actorId: string, id: string, input: UpdateUserInput): Promise<User> {
    const current = await this.find(id);
    const role = input.role ?? current.role;
    const branchId = input.branchId === undefined ? current.branchId : input.branchId;
    if (actorId === id && role !== current.role) {
      throw new BadRequestException('No podés cambiar tu propio rol.');
    }
    assertSellerBranch(role, branchId);
    await this.assertBranch(input.branchId);

    const { password, ...data } = input;
    try {
      const row = await this.prisma.user.update({
        where: { id },
        data: { ...data, ...(password ? { passwordHash: await hash(password) } : {}) },
        include: { branch: true },
      });
      // The access token carries the role: a new role or password needs a new session.
      if (password || role !== current.role) await this.auth.revokeAllSessions(id);
      await this.audit.record({
        action: 'UPDATED',
        entity: 'users',
        entityId: id,
        // The password never reaches the log: only that it changed.
        diff: diffOf(current, data, USER_AUDIT_FIELDS),
        meta: {
          fullName: row.fullName,
          email: row.email,
          ...(password ? { passwordChanged: true } : {}),
        },
      });
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(EMAIL_TAKEN);
      throw error;
    }
  }

  async setActive(actorId: string, id: string, active: boolean): Promise<User> {
    if (actorId === id && !active) {
      throw new BadRequestException('No podés desactivar tu propio usuario.');
    }
    const current = await this.find(id);
    const row = await this.prisma.user.update({
      where: { id },
      data: { active },
      include: { branch: true },
    });
    if (!active) await this.auth.revokeAllSessions(id);
    await this.audit.recordChange(
      'users',
      id,
      current,
      { active },
      {
        fullName: row.fullName,
        email: row.email,
      },
    );
    return toUser(row);
  }

  private async find(id: string): Promise<UserRow> {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { branch: true } });
    if (!user) throw new NotFoundException('No encontramos el usuario.');
    return user;
  }

  private async assertBranch(branchId: string | null | undefined): Promise<void> {
    if (!branchId) return;
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch?.active)
      throw new BadRequestException('La sucursal elegida no existe o está inactiva.');
  }
}
