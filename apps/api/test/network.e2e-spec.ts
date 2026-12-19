import { type Role } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type LoggedIn, type TestContext, createTestApp, loginAs, resetDatabase } from './fixtures';

const API = '/api/v1';

describe('Network (e2e)', () => {
  let ctx: TestContext;
  let as: Record<Role, LoggedIn & { id: string }>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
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

  async function createStop(
    name: string,
    city = name,
    coords: { lat?: string; lng?: string } = {},
  ): Promise<string> {
    const res = await ctx.http
      .post(`${API}/stops`)
      .set(as.OPERATOR.auth)
      .send({ name, city, province: 'Buenos Aires', ...coords })
      .expect(201);
    return res.body.id as string;
  }

  async function createLineWithRoute(): Promise<{ lineId: string; routeId: string }> {
    const line = await ctx.http
      .post(`${API}/lines`)
      .set(as.OPERATOR.auth)
      .send({ code: 'l1', name: 'Buenos Aires - Córdoba' })
      .expect(201);
    const route = await ctx.http
      .post(`${API}/lines/${line.body.id}/routes`)
      .set(as.OPERATOR.auth)
      .send({ direction: 'OUTBOUND', name: 'Retiro a Córdoba' })
      .expect(201);
    return { lineId: line.body.id as string, routeId: route.body.id as string };
  }

  const row = (stopId: string, minutesFromStart: number, fareFromStart: number) => ({
    stopId,
    minutesFromStart,
    fareFromStart,
  });

  describe('permissions (SPEC §4)', () => {
    it('stops and lines are public to read, only admins and operations write', async () => {
      await ctx.http.get(`${API}/stops`).expect(200);
      await ctx.http.get(`${API}/lines`).expect(200);
      for (const role of ['SELLER', 'DRIVER', 'CUSTOMER'] as const) {
        await ctx.http.post(`${API}/stops`).set(as[role].auth).send({}).expect(403);
        await ctx.http.post(`${API}/lines`).set(as[role].auth).send({}).expect(403);
      }
      await ctx.http.post(`${API}/stops`).send({}).expect(401);
    });

    it('route details are for admins and operations', async () => {
      const { routeId } = await createLineWithRoute();
      await ctx.http.get(`${API}/routes/${routeId}`).set(as.ADMIN.auth).expect(200);
      await ctx.http.get(`${API}/routes/${routeId}`).set(as.SELLER.auth).expect(403);
      await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.CUSTOMER.auth)
        .send({})
        .expect(403);
    });
  });

  describe('stops', () => {
    it('autocompletes by name or city and hides retired stops from the public', async () => {
      await createStop('Terminal de Retiro', 'Buenos Aires');
      const rosario = await createStop('Terminal Mariano Moreno', 'Rosario');
      await ctx.http.delete(`${API}/stops/${rosario}`).set(as.OPERATOR.auth).expect(204);

      const byCity = await ctx.http.get(`${API}/stops?q=aires`).expect(200);
      expect(byCity.body.data.map((s: { name: string }) => s.name)).toEqual(['Terminal de Retiro']);

      const publicAll = await ctx.http.get(`${API}/stops?active=false`).expect(200);
      expect(publicAll.body.meta.total).toBe(1);
      const staff = await ctx.http
        .get(`${API}/stops?active=false`)
        .set(as.OPERATOR.auth)
        .expect(200);
      expect(staff.body.data.map((s: { id: string }) => s.id)).toEqual([rosario]);
    });

    it('ignores accents and case, and takes % and _ literally', async () => {
      await createStop('Terminal de Córdoba', 'Córdoba');
      await createStop('Villa María', 'Villa María');
      const names = async (q: string) =>
        (await ctx.http.get(`${API}/stops?q=${encodeURIComponent(q)}`).expect(200)).body.data.map(
          (s: { name: string }) => s.name,
        );
      expect(await names('cordoba')).toEqual(['Terminal de Córdoba']);
      expect(await names('CÓRDOBA')).toEqual(['Terminal de Córdoba']);
      expect(await names('maria')).toEqual(['Villa María']);
      expect(await names('%')).toEqual([]);
      expect(await names('_')).toEqual([]);
    });

    it('does not retire a stop of an active route', async () => {
      const { routeId } = await createLineWithRoute();
      const a = await createStop('A');
      const b = await createStop('B');
      await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(b, 60, 1000)] })
        .expect(200);
      await ctx.http.delete(`${API}/stops/${a}`).set(as.OPERATOR.auth).expect(409);
    });
  });

  describe('terminals are stops', () => {
    async function createTerminal(): Promise<string> {
      const res = await ctx.http
        .post(`${API}/terminals`)
        .set(as.ADMIN.auth)
        .send({
          name: 'Terminal de Córdoba',
          city: 'Córdoba',
          province: 'Córdoba',
          address: 'Bv. Perón 380',
        })
        .expect(201);
      return res.body.id as string;
    }

    const terminalStop = async () => {
      const res = await ctx.http.get(`${API}/stops?q=Terminal`).set(as.OPERATOR.auth).expect(200);
      return res.body.data.find((s: { terminalId: string | null }) => s.terminalId);
    };

    it('creating a terminal creates its stop and editing it keeps them in sync', async () => {
      const id = await createTerminal();
      expect(await terminalStop()).toMatchObject({
        name: 'Terminal de Córdoba',
        city: 'Córdoba',
        terminalId: id,
        active: true,
      });

      await ctx.http
        .patch(`${API}/terminals/${id}`)
        .set(as.ADMIN.auth)
        .send({ name: 'Terminal Córdoba', address: 'Bv. Perón 400' })
        .expect(200);
      expect(await terminalStop()).toMatchObject({
        name: 'Terminal Córdoba',
        address: 'Bv. Perón 400',
      });
    });

    it('the stop of a terminal is edited only from the terminal', async () => {
      await createTerminal();
      const stop = await terminalStop();
      const res = await ctx.http
        .patch(`${API}/stops/${stop.id}`)
        .set(as.OPERATOR.auth)
        .send({ name: 'Otra' })
        .expect(409);
      expect(res.body.message).toMatch(/se edita desde Terminales/);
      await ctx.http.delete(`${API}/stops/${stop.id}`).set(as.OPERATOR.auth).expect(409);
    });

    it('retiring a terminal retires its stop, unless the stop is in an active route', async () => {
      const id = await createTerminal();
      const stop = await terminalStop();
      const other = await createStop('Villa María');
      const { routeId } = await createLineWithRoute();
      await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(other, 0, 0), row(stop.id, 120, 9000)] })
        .expect(200);
      const blocked = await ctx.http
        .delete(`${API}/terminals/${id}`)
        .set(as.ADMIN.auth)
        .expect(409);
      expect(blocked.body.message).toMatch(/recorridos activos/);

      await ctx.http.delete(`${API}/routes/${routeId}`).set(as.OPERATOR.auth).expect(204);
      await ctx.http.delete(`${API}/terminals/${id}`).set(as.ADMIN.auth).expect(204);
      expect(await terminalStop()).toMatchObject({ id: stop.id, active: false });
    });
  });

  describe('lines and routes', () => {
    it('normalizes the code and rejects a repeated code or direction', async () => {
      const { lineId } = await createLineWithRoute();
      const line = await ctx.http.get(`${API}/lines/${lineId}`).set(as.ADMIN.auth).expect(200);
      expect(line.body).toMatchObject({
        code: 'L1',
        routes: [{ direction: 'OUTBOUND', stopCount: 0 }],
      });

      await ctx.http
        .post(`${API}/lines`)
        .set(as.ADMIN.auth)
        .send({ code: 'L 1', name: 'Otra' })
        .expect(409);
      const dup = await ctx.http
        .post(`${API}/lines/${lineId}/routes`)
        .set(as.ADMIN.auth)
        .send({ direction: 'OUTBOUND', name: 'Otra ida' })
        .expect(409);
      expect(dup.body.message).toBe('La línea ya tiene un recorrido de ida.');
    });

    it('the public only sees active lines and routes', async () => {
      const { lineId, routeId } = await createLineWithRoute();
      await ctx.http.delete(`${API}/routes/${routeId}`).set(as.OPERATOR.auth).expect(204);
      const pub = await ctx.http.get(`${API}/lines`).expect(200);
      expect(pub.body.data[0].routes).toEqual([]);

      await ctx.http.delete(`${API}/lines/${lineId}`).set(as.OPERATOR.auth).expect(204);
      expect((await ctx.http.get(`${API}/lines`).expect(200)).body.meta.total).toBe(0);
      expect(
        (await ctx.http.get(`${API}/lines`).set(as.ADMIN.auth).expect(200)).body.meta.total,
      ).toBe(1);
    });
  });

  describe('PUT /routes/:id/stops', () => {
    it('saves the ordered stops with fares as strings and a summary', async () => {
      const { routeId } = await createLineWithRoute();
      const [a, b, c] = [
        await createStop('A', 'Retiro', { lat: '-34.5889', lng: '-58.3746' }),
        await createStop('B', 'Rosario'),
        await createStop('C', 'Córdoba'),
      ];
      const res = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({
          stops: [row(a, 0, 0), { ...row(b, 240, 18500.5), dwellMinutes: 15 }, row(c, 600, 42000)],
        })
        .expect(200);
      expect(res.body).toMatchObject({
        lineCode: 'L1',
        stopCount: 3,
        origin: 'Retiro',
        destination: 'Córdoba',
        durationMinutes: 600,
      });
      expect(
        res.body.stops.map((s: { stopOrder: number; fareFromStart: string }) => [
          s.stopOrder,
          s.fareFromStart,
        ]),
      ).toEqual([
        [1, '0.00'],
        [2, '18500.50'],
        [3, '42000.00'],
      ]);
      // The map of the route needs the coordinates; a stop without them sends nulls.
      expect(res.body.stops[0]).toMatchObject({ lat: '-34.5889', lng: '-58.3746' });
      expect(res.body.stops[1]).toMatchObject({ lat: null, lng: null });
    });

    it('reorders in one transaction and keeps the row ids', async () => {
      const { routeId } = await createLineWithRoute();
      const [a, b, c] = [await createStop('A'), await createStop('B'), await createStop('C')];
      const first = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(b, 60, 100), row(c, 120, 200)] })
        .expect(200);
      const idOf = (body: { stops: { stopId: string; id: string }[] }, stopId: string) =>
        body.stops.find((s) => s.stopId === stopId)?.id;

      // B and C swap orders: only valid because the unique (route, order) is deferred.
      const second = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(c, 60, 100), row(b, 120, 200)] })
        .expect(200);
      expect(second.body.stops.map((s: { stopId: string }) => s.stopId)).toEqual([a, c, b]);
      expect(idOf(second.body, b)).toBe(idOf(first.body, b));

      // Dropping a stop removes its row.
      const third = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(b, 120, 200)] })
        .expect(200);
      expect(third.body.stopCount).toBe(2);
      expect(await ctx.prisma.routeStop.count({ where: { routeId } })).toBe(2);
    });

    it('rejects fares that do not grow, with the path of the row', async () => {
      const { routeId } = await createLineWithRoute();
      const [a, b] = [await createStop('A'), await createStop('B')];
      const res = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(b, 60, 0)] })
        .expect(400);
      expect(res.body.details).toEqual([
        expect.objectContaining({ path: ['stops', 1, 'fareFromStart'] }),
      ]);
    });

    it('rejects retired stops', async () => {
      const { routeId } = await createLineWithRoute();
      const [a, b] = [await createStop('A'), await createStop('B')];
      await ctx.http.delete(`${API}/stops/${b}`).set(as.OPERATOR.auth).expect(204);
      const res = await ctx.http
        .put(`${API}/routes/${routeId}/stops`)
        .set(as.OPERATOR.auth)
        .send({ stops: [row(a, 0, 0), row(b, 60, 100)] })
        .expect(400);
      expect(res.body.details[0].path).toEqual(['stops', 1, 'stopId']);
    });
  });
});
