import { type AuditLogEntry, type Role } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  type LoggedIn,
  type TestContext,
  cookiePair,
  createTestApp,
  login,
  loginAs,
  resetDatabase,
} from './fixtures';

const API = '/api/v1';

describe('Base administration (e2e)', () => {
  let ctx: TestContext;
  let as: Record<Role, LoggedIn & { id: string }>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    await ctx.prisma.companySettings.create({
      data: { id: 1, legalName: 'Ruta SA', tradeName: 'Ruta', taxId: '30-12345678-9' },
    });
    as = {
      ADMIN: await loginAs(ctx, 'ADMIN'),
      OPERATOR: await loginAs(ctx, 'OPERATOR'),
      SELLER: await loginAs(ctx, 'SELLER'),
      DRIVER: await loginAs(ctx, 'DRIVER'),
      CUSTOMER: await loginAs(ctx, 'CUSTOMER'),
    };
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  describe('permissions (SPEC §4)', () => {
    const cases: [string, string, Role[]][] = [
      ['GET', '/company', ['ADMIN', 'OPERATOR', 'SELLER']],
      ['GET', '/users', ['ADMIN']],
      ['GET', '/branches', ['ADMIN', 'OPERATOR', 'SELLER']],
    ];

    it.each(cases)('%s %s is limited to %j', async (method, path, allowed) => {
      for (const role of Object.keys(as) as Role[]) {
        const req =
          method === 'GET' ? ctx.http.get(`${API}${path}`) : ctx.http.post(`${API}${path}`);
        const res = await req.set(as[role].auth);
        expect([role, res.status]).toEqual([role, allowed.includes(role) ? 200 : 403]);
      }
      await ctx.http.get(`${API}${path}`).expect(401);
    });

    it('only admins write', async () => {
      await ctx.http.post(`${API}/branches`).set(as.OPERATOR.auth).send({}).expect(403);
      await ctx.http.post(`${API}/terminals`).set(as.SELLER.auth).send({}).expect(403);
      await ctx.http.put(`${API}/company`).set(as.OPERATOR.auth).send({}).expect(403);
      await ctx.http.post(`${API}/users`).set(as.OPERATOR.auth).send({}).expect(403);
    });
  });

  describe('company', () => {
    const company = {
      legalName: 'Ruta Nacional S.A.',
      tradeName: 'Ruta Nacional',
      taxId: '30-71234567-8',
      email: '',
      phone: '0810 555',
      seatHoldMinutes: 12,
      cancelMinHours: 48,
      refundPercent: 75.5,
      cancelPolicy: 'Hasta 48 h antes.',
    };

    it('updates the settings and keeps money-like values as strings', async () => {
      const res = await ctx.http.put(`${API}/company`).set(as.ADMIN.auth).send(company).expect(200);
      expect(res.body).toMatchObject({
        tradeName: 'Ruta Nacional',
        email: null,
        seatHoldMinutes: 12,
        refundPercent: '75.50',
        logoUrl: null,
      });
    });

    it('rejects out of range values and unknown logos', async () => {
      await ctx.http
        .put(`${API}/company`)
        .set(as.ADMIN.auth)
        .send({ ...company, seatHoldMinutes: 60 })
        .expect(400);
      await ctx.http
        .put(`${API}/company`)
        .set(as.ADMIN.auth)
        .send({ ...company, logoFileId: '8f14e45f-ceea-4e7a-9e3a-0c8a3a6b5f10' })
        .expect(400);
    });

    it('links an uploaded logo and returns its public URL', async () => {
      const ticket = await ctx.http
        .post(`${API}/files/upload-url`)
        .set(as.ADMIN.auth)
        .send({ purpose: 'COMPANY_LOGO', mimeType: 'image/png', size: 1024 })
        .expect(201);
      expect(ticket.body.key).toMatch(/^boleteria\/public\/company\/[\w-]+\.png$/);
      expect(ticket.body.uploadUrl).toContain('X-Amz-Signature');

      // Not uploaded yet: cannot be linked.
      await ctx.http
        .put(`${API}/company`)
        .set(as.ADMIN.auth)
        .send({ ...company, logoFileId: ticket.body.fileId })
        .expect(400);

      // Simulates the confirmation (HeadObject needs a real bucket).
      await ctx.prisma.storedFile.update({
        where: { id: ticket.body.fileId },
        data: { status: 'UPLOADED' },
      });
      const res = await ctx.http
        .put(`${API}/company`)
        .set(as.ADMIN.auth)
        .send({ ...company, logoFileId: ticket.body.fileId })
        .expect(200);
      expect(res.body.logoUrl).toBe(`https://files.example.test/${ticket.body.key}`);
    });

    it('does not let other roles upload the logo, nor accept PDFs as a logo', async () => {
      await ctx.http
        .post(`${API}/files/upload-url`)
        .set(as.OPERATOR.auth)
        .send({ purpose: 'COMPANY_LOGO', mimeType: 'image/png', size: 1024 })
        .expect(403);
      await ctx.http
        .post(`${API}/files/upload-url`)
        .set(as.ADMIN.auth)
        .send({ purpose: 'COMPANY_LOGO', mimeType: 'application/pdf', size: 1024 })
        .expect(400);
      await ctx.http
        .post(`${API}/files/upload-url`)
        .set(as.ADMIN.auth)
        .send({ purpose: 'COMPANY_LOGO', mimeType: 'image/png', size: 6 * 1024 * 1024 })
        .expect(400);
    });
  });

  describe('branches', () => {
    it('creates, lists, edits and deactivates', async () => {
      const created = await ctx.http
        .post(`${API}/branches`)
        .set(as.ADMIN.auth)
        .send({ name: 'Sucursal Mendoza', city: 'Mendoza', address: 'Videla 100' })
        .expect(201);
      expect(created.body).toMatchObject({ name: 'Sucursal Mendoza', phone: null, active: true });

      const list = await ctx.http
        .get(`${API}/branches?q=mendo&limit=5`)
        .set(as.SELLER.auth)
        .expect(200);
      expect(list.body.meta).toEqual({ page: 1, limit: 5, total: 1 });

      await ctx.http
        .patch(`${API}/branches/${created.body.id}`)
        .set(as.ADMIN.auth)
        .send({ phone: '0261 400' })
        .expect(200);
      await ctx.http.delete(`${API}/branches/${created.body.id}`).set(as.ADMIN.auth).expect(204);
      const after = await ctx.http.get(`${API}/branches/${created.body.id}`).set(as.ADMIN.auth);
      expect(after.body.active).toBe(false);
    });

    it('refuses to deactivate a branch with active sellers', async () => {
      const seller = await ctx.prisma.user.findUniqueOrThrow({ where: { id: as.SELLER.id } });
      const res = await ctx.http
        .delete(`${API}/branches/${seller.branchId}`)
        .set(as.ADMIN.auth)
        .expect(409);
      expect(res.body.message).toMatch(/1 vendedor activo/);
    });

    it('answers 400 for malformed ids and 404 for unknown ones', async () => {
      await ctx.http.get(`${API}/branches/abc`).set(as.ADMIN.auth).expect(400);
      await ctx.http
        .get(`${API}/branches/8f14e45f-ceea-4e7a-9e3a-0c8a3a6b5f10`)
        .set(as.ADMIN.auth)
        .expect(404);
    });
  });

  describe('audit log', () => {
    it('records who changed a branch, what changed and from where', async () => {
      const created = await ctx.http
        .post(`${API}/branches`)
        .set(as.ADMIN.auth)
        .send({ name: 'Sucursal Salta', city: 'Salta', address: 'Belgrano 1' })
        .expect(201);
      const id = created.body.id as string;
      await ctx.http
        .patch(`${API}/branches/${id}`)
        .set(as.ADMIN.auth)
        .send({ phone: '0387 400', name: 'Sucursal Salta' })
        .expect(200);
      // Nothing changed: no entry.
      await ctx.http
        .patch(`${API}/branches/${id}`)
        .set(as.ADMIN.auth)
        .send({ phone: '0387 400' })
        .expect(200);
      await ctx.http.delete(`${API}/branches/${id}`).set(as.ADMIN.auth).expect(204);

      const res = await ctx.http
        .get(`${API}/audit-logs?entity=branches`)
        .set(as.ADMIN.auth)
        .expect(200);
      const entries = res.body.data as AuditLogEntry[];
      expect(entries.map((e) => e.action)).toEqual(['DEACTIVATED', 'UPDATED', 'CREATED']);
      expect(entries[1]).toMatchObject({
        entityId: id,
        diff: { phone: [null, '0387 400'] },
        meta: { name: 'Sucursal Salta' },
        user: { id: as.ADMIN.id, role: 'ADMIN' },
      });
      const row = await ctx.prisma.auditLog.findFirstOrThrow({ where: { action: 'CREATED' } });
      expect(row.ip).toBeTruthy();
    });

    it('never stores a password, only that it changed', async () => {
      await ctx.http
        .patch(`${API}/users/${as.SELLER.id}`)
        .set(as.ADMIN.auth)
        .send({ password: 'otra-clave-123', fullName: 'Vendedora Nueva' })
        .expect(200);
      const entry = await ctx.prisma.auditLog.findFirstOrThrow({ where: { entity: 'users' } });
      expect(JSON.stringify(entry)).not.toContain('otra-clave');
      expect(entry.meta).toMatchObject({ passwordChanged: true });
      expect(Object.keys(entry.diff as object)).toEqual(['fullName']);
    });

    it('is only for admins and filters by action and dates', async () => {
      for (const role of ['OPERATOR', 'SELLER', 'DRIVER', 'CUSTOMER'] as Role[]) {
        await ctx.http.get(`${API}/audit-logs`).set(as[role].auth).expect(403);
      }
      await ctx.http
        .post(`${API}/branches`)
        .set(as.ADMIN.auth)
        .send({ name: 'Sucursal Jujuy', city: 'Jujuy', address: 'Lavalle 1' })
        .expect(201);
      const created = await ctx.http
        .get(`${API}/audit-logs?action=CREATED&from=2020-01-01`)
        .set(as.ADMIN.auth)
        .expect(200);
      expect(created.body.meta.total).toBe(1);
      const before = await ctx.http
        .get(`${API}/audit-logs?to=2020-01-01`)
        .set(as.ADMIN.auth)
        .expect(200);
      expect(before.body.meta.total).toBe(0);
      await ctx.http.get(`${API}/audit-logs?action=HACKED`).set(as.ADMIN.auth).expect(400);
    });
  });

  describe('terminals', () => {
    it('is public for reading and hides inactive terminals from non admins', async () => {
      const created = await ctx.http
        .post(`${API}/terminals`)
        .set(as.ADMIN.auth)
        .send({
          name: 'Terminal del Sol',
          city: 'Mendoza',
          province: 'Mendoza',
          address: 'Videla 100',
          lat: -32.8935,
          lng: '-68.8302',
        })
        .expect(201);
      expect(created.body).toMatchObject({ lat: '-32.8935', lng: '-68.8302', branchName: null });

      const pub = await ctx.http.get(`${API}/terminals`).expect(200);
      expect(pub.body.meta.total).toBe(1);

      await ctx.http.delete(`${API}/terminals/${created.body.id}`).set(as.ADMIN.auth).expect(204);
      expect((await ctx.http.get(`${API}/terminals`).expect(200)).body.meta.total).toBe(0);
      const admin = await ctx.http.get(`${API}/terminals`).set(as.ADMIN.auth).expect(200);
      expect(admin.body.data[0]).toMatchObject({ active: false });
    });

    it('validates coordinates', async () => {
      await ctx.http
        .post(`${API}/terminals`)
        .set(as.ADMIN.auth)
        .send({ name: 'X', city: 'X', province: 'Mendoza', address: 'X', lat: 120 })
        .expect(400);
    });

    it('only takes Argentine provinces from the list', async () => {
      const res = await ctx.http
        .post(`${API}/terminals`)
        .set(as.ADMIN.auth)
        .send({ name: 'X', city: 'X', province: 'Mendosa', address: 'X' })
        .expect(400);
      expect(res.body.details).toContainEqual(
        expect.objectContaining({ path: ['province'], message: 'Elegí una provincia.' }),
      );
    });
  });

  describe('users', () => {
    it('creates a seller with a branch and refuses one without', async () => {
      const branch = await ctx.prisma.branch.create({
        data: { name: 'Retiro', city: 'Buenos Aires', address: 'Antártida 1250' },
      });
      const noBranch = await ctx.http
        .post(`${API}/users`)
        .set(as.ADMIN.auth)
        .send({ fullName: 'Vera', email: 'vera@test.com', role: 'SELLER', password: 'clave-larga' })
        .expect(400);
      expect(noBranch.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ path: ['branchId'] })]),
      );

      const res = await ctx.http
        .post(`${API}/users`)
        .set(as.ADMIN.auth)
        .send({
          fullName: 'Vera',
          email: 'Vera@Test.com',
          role: 'SELLER',
          branchId: branch.id,
          password: 'clave-larga',
        })
        .expect(201);
      expect(res.body).toMatchObject({
        email: 'vera@test.com',
        branchName: 'Retiro',
        emailVerified: true,
      });
      expect(res.body).not.toHaveProperty('passwordHash');

      await ctx.http
        .post(`${API}/users`)
        .set(as.ADMIN.auth)
        .send({
          fullName: 'Otra',
          email: 'vera@test.com',
          role: 'OPERATOR',
          password: 'clave-larga',
        })
        .expect(409);
    });

    it('filters by role and active state', async () => {
      const res = await ctx.http
        .get(`${API}/users?role=DRIVER&active=true`)
        .set(as.ADMIN.auth)
        .expect(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].role).toBe('DRIVER');
    });

    it('deactivating a user closes their sessions; admins cannot deactivate themselves', async () => {
      const driver = await ctx.prisma.user.findUniqueOrThrow({ where: { id: as.DRIVER.id } });
      const session = await login(ctx, driver.email);

      await ctx.http
        .patch(`${API}/users/${driver.id}/status`)
        .set(as.ADMIN.auth)
        .send({ active: false })
        .expect(200);
      await ctx.http
        .post(`${API}/auth/refresh`)
        .set('Cookie', cookiePair(session.cookies, 'bl_refresh'))
        .expect(401);

      await ctx.http
        .patch(`${API}/users/${as.ADMIN.id}/status`)
        .set(as.ADMIN.auth)
        .send({ active: false })
        .expect(400);
    });

    it('changing the role of a seller to operator works; turning someone into a seller needs a branch', async () => {
      await ctx.http
        .patch(`${API}/users/${as.SELLER.id}`)
        .set(as.ADMIN.auth)
        .send({ role: 'OPERATOR', branchId: null })
        .expect(200);
      await ctx.http
        .patch(`${API}/users/${as.DRIVER.id}`)
        .set(as.ADMIN.auth)
        .send({ role: 'SELLER' })
        .expect(400);
      await ctx.http
        .patch(`${API}/users/${as.ADMIN.id}`)
        .set(as.ADMIN.auth)
        .send({ role: 'OPERATOR' })
        .expect(400);
    });
  });
});
