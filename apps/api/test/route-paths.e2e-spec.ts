import { type RouteDetail, type TracedRoutePath } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startFakeOsrm } from './fake-osrm';
import { type LoggedIn, type TestContext, createTestApp, loginAs, resetDatabase } from './fixtures';

const API = '/api/v1';

describe('Route paths (e2e)', () => {
  let ctx: TestContext;
  let osrm: ReturnType<typeof startFakeOsrm>;
  let operator: LoggedIn;
  let routeId: string;
  let stops: { retiro: string; rosario: string; cordoba: string; nowhere: string };

  beforeAll(async () => {
    osrm = startFakeOsrm();
    await osrm.ready;
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
    await osrm.close();
  });

  async function createStop(name: string, lat?: string, lng?: string): Promise<string> {
    const res = await ctx.http
      .post(`${API}/stops`)
      .set(operator.auth)
      .send({ name, city: name, province: 'Buenos Aires', lat, lng })
      .expect(201);
    return res.body.id as string;
  }

  async function setStops(ids: string[]) {
    await ctx.http
      .put(`${API}/routes/${routeId}/stops`)
      .set(operator.auth)
      .send({
        stops: ids.map((stopId, i) => ({
          stopId,
          minutesFromStart: i * 120,
          fareFromStart: i * 1000,
        })),
      })
      .expect(200);
  }

  const leg = (fromStopId: string, toStopId: string, points: [number, number][]) => ({
    fromStopId,
    toStopId,
    points,
    source: 'MANUAL' as const,
  });

  const getRoute = async () =>
    (await ctx.http.get(`${API}/routes/${routeId}`).set(operator.auth).expect(200))
      .body as RouteDetail;

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    osrm.state.failing = false;
    operator = await loginAs(ctx, 'OPERATOR');
    stops = {
      retiro: await createStop('Retiro', '-34.591000', '-58.374000'),
      rosario: await createStop('Rosario', '-32.947000', '-60.639000'),
      cordoba: await createStop('Córdoba', '-31.420000', '-64.188000'),
      nowhere: await createStop('Sin coordenadas'),
    };
    const line = await ctx.http
      .post(`${API}/lines`)
      .set(operator.auth)
      .send({ code: 'l1', name: 'Buenos Aires - Córdoba' })
      .expect(201);
    const route = await ctx.http
      .post(`${API}/lines/${line.body.id}/routes`)
      .set(operator.auth)
      .send({ direction: 'OUTBOUND', name: 'Retiro a Córdoba' })
      .expect(201);
    routeId = route.body.id as string;
    await setStops([stops.retiro, stops.rosario, stops.cordoba]);
  });

  it('starts with straight legs and saves waypoints per leg', async () => {
    expect((await getRoute()).legs).toEqual([]);
    const res = await ctx.http
      .put(`${API}/routes/${routeId}/path`)
      .set(operator.auth)
      .send({
        legs: [
          leg(stops.rosario, stops.cordoba, [[-32.1234567, -62.5]]),
          leg(stops.retiro, stops.rosario, []),
        ],
      })
      .expect(200);
    // The empty leg stays straight; coordinates keep six decimals.
    expect((res.body as RouteDetail).legs).toEqual([
      leg(stops.rosario, stops.cordoba, [[-32.123457, -62.5]]),
    ]);
    expect(await getRoute()).toMatchObject({ legs: res.body.legs });

    const audit = await ctx.prisma.auditLog.findFirst({ where: { action: 'PATH_UPDATED' } });
    expect(audit).toMatchObject({ entityId: routeId, diff: { legs: [0, 1] } });
  });

  it('rejects a leg between stops that are not next to each other', async () => {
    const res = await ctx.http
      .put(`${API}/routes/${routeId}/path`)
      .set(operator.auth)
      .send({ legs: [leg(stops.retiro, stops.cordoba, [[-33, -61]])] })
      .expect(400);
    expect(res.body.details[0].path).toEqual(['legs', 0]);
  });

  it('keeps the legs that survive a change of stops and drops the rest', async () => {
    await ctx.http
      .put(`${API}/routes/${routeId}/path`)
      .set(operator.auth)
      .send({
        legs: [
          leg(stops.retiro, stops.rosario, [[-33.5, -59.5]]),
          leg(stops.rosario, stops.cordoba, [[-32, -62]]),
        ],
      })
      .expect(200);
    // A stop goes in between Rosario and Córdoba: that leg loses its path, the first keeps it.
    await setStops([stops.retiro, stops.rosario, stops.nowhere, stops.cordoba]);
    const route = await getRoute();
    expect(route.legs.map((l) => [l.fromStopId, l.toStopId])).toEqual([
      [stops.retiro, stops.rosario],
    ]);
    expect(await ctx.prisma.routeLeg.count()).toBe(1);
  });

  it('traces the road with OSRM without saving it', async () => {
    const res = await ctx.http
      .post(`${API}/routes/${routeId}/path/trace`)
      .set(operator.auth)
      .send({})
      .expect(200);
    const traced = res.body as TracedRoutePath;
    expect(traced.skipped).toEqual([]);
    expect(traced.legs.map((l) => [l.fromStopId, l.toStopId, l.source])).toEqual([
      [stops.retiro, stops.rosario, 'AUTO'],
      [stops.rosario, stops.cordoba, 'AUTO'],
    ]);
    // The curve of the fake road survives the simplification.
    expect(traced.legs[0]!.points.length).toBeGreaterThan(5);
    expect(await ctx.prisma.routeLeg.count()).toBe(0);
  });

  it('traces one leg, and skips the legs whose stops have no coordinates', async () => {
    const one = await ctx.http
      .post(`${API}/routes/${routeId}/path/trace`)
      .set(operator.auth)
      .send({ fromStopId: stops.rosario, toStopId: stops.cordoba })
      .expect(200);
    expect((one.body as TracedRoutePath).legs).toHaveLength(1);

    await setStops([stops.retiro, stops.nowhere, stops.cordoba]);
    const res = await ctx.http
      .post(`${API}/routes/${routeId}/path/trace`)
      .set(operator.auth)
      .send({})
      .expect(200);
    expect(res.body).toEqual({
      legs: [],
      skipped: ['Retiro → Sin coordenadas', 'Sin coordenadas → Córdoba'],
    });
  });

  it('answers 502 when OSRM fails, and 400 for stops that are not next to each other', async () => {
    osrm.state.failing = true;
    const res = await ctx.http
      .post(`${API}/routes/${routeId}/path/trace`)
      .set(operator.auth)
      .send({})
      .expect(502);
    expect(res.body.message).toBe(
      'No pudimos trazar el recorrido. Probá de nuevo o dibujalo a mano.',
    );
    await ctx.http
      .post(`${API}/routes/${routeId}/path/trace`)
      .set(operator.auth)
      .send({ fromStopId: stops.retiro, toStopId: stops.cordoba })
      .expect(400);
  });

  it('is only for admins and operations', async () => {
    for (const role of ['SELLER', 'DRIVER', 'CUSTOMER'] as const) {
      const user = await loginAs(ctx, role);
      await ctx.http
        .put(`${API}/routes/${routeId}/path`)
        .set(user.auth)
        .send({ legs: [] })
        .expect(403);
      await ctx.http
        .post(`${API}/routes/${routeId}/path/trace`)
        .set(user.auth)
        .send({})
        .expect(403);
    }
    const admin = await loginAs(ctx, 'ADMIN');
    await ctx.http
      .put(`${API}/routes/${routeId}/path`)
      .set(admin.auth)
      .send({ legs: [] })
      .expect(200);
  });
});
