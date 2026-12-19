import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type Role } from '@boleteria/shared';
import { hash } from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MailService } from '../src/modules/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  http: ReturnType<typeof request>;
  mail: MailService;
}

/** Boots the real AppModule with the same HTTP setup as main.ts. */
export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  setupApp(app);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    http: request(app.getHttpServer()),
    mail: app.get(MailService),
  };
}

/** Empties the domain tables (the e2e suites run one file at a time). */
export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE audit_logs, tickets, purchases, trips, schedules, company_settings, refresh_tokens, user_tokens, driver_profiles, users, route_stops, routes, lines, stops, vehicles, layout_seats, seat_layouts, terminals, branches, files RESTART IDENTITY CASCADE',
  );
}

export const TEST_PASSWORD = 'secreto-123';
let passwordHash: Promise<string> | undefined;

export async function createUser(
  prisma: PrismaService,
  role: Role,
  overrides: { email?: string; branchId?: string; active?: boolean; verified?: boolean } = {},
) {
  passwordHash ??= hash(TEST_PASSWORD);
  let branchId = overrides.branchId;
  if (role === 'SELLER' && !branchId) {
    const branch = await prisma.branch.create({
      data: { name: `Sucursal ${Date.now()}`, city: 'Rosario', address: 'Cafferata 702' },
    });
    branchId = branch.id;
  }
  return prisma.user.create({
    data: {
      email: overrides.email ?? `${role.toLowerCase()}-${Date.now()}-${Math.random()}@test.com`,
      fullName: `Usuario ${role}`,
      role,
      branchId,
      passwordHash: await passwordHash,
      active: overrides.active ?? true,
      emailVerifiedAt: overrides.verified === false ? null : new Date(),
    },
  });
}

export interface LoggedIn {
  token: string;
  cookies: string[];
  auth: { Authorization: string };
}

export async function login(
  ctx: TestContext,
  email: string,
  password = TEST_PASSWORD,
): Promise<LoggedIn> {
  const res = await ctx.http.post('/api/v1/auth/login').send({ email, password }).expect(200);
  const token = res.body.accessToken as string;
  return { token, cookies: setCookies(res), auth: { Authorization: `Bearer ${token}` } };
}

/** Creates a user with the role and signs it in. */
export async function loginAs(ctx: TestContext, role: Role): Promise<LoggedIn & { id: string }> {
  const user = await createUser(ctx.prisma, role);
  return { id: user.id, ...(await login(ctx, user.email)) };
}

export function setCookies(res: { headers: Record<string, unknown> }): string[] {
  const raw = res.headers['set-cookie'];
  return Array.isArray(raw) ? (raw as string[]) : typeof raw === 'string' ? [raw] : [];
}

/** `name=value` pair of a Set-Cookie header, ready for a Cookie header. */
export function cookiePair(cookies: string[], name: string): string {
  const found = cookies.find((c) => c.startsWith(`${name}=`));
  if (!found) throw new Error(`Cookie ${name} not set`);
  return found.split(';')[0]!;
}

/** Token inside the last link of the last email. */
export function lastMailToken(mail: MailService): string {
  const text = mail.outbox.at(-1)?.text ?? '';
  const match = /\/(?:verificar-email|restablecer)\/([\w-]+)/.exec(text);
  if (!match?.[1]) throw new Error('No link in the last email');
  return match[1];
}
