import { type Line, type Paginated, type SearchResult, type Stop } from '@boleteria/shared';
import { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CacheService } from '../src/common/cache/cache.service';
import { OsrmService } from '../src/modules/network/osrm.service';
import { ReportsService } from '../src/modules/reports/reports.service';
import { type LoggedIn, type TestContext, createTestApp, createUser, login } from './fixtures';

const REDIS_URL = process.env.REDIS_URL_TEST;
const api = (path: string) => `/api/v1${path}`;

/** Changes made with Prisma do not invalidate: they show whether an answer came from the cache. */
describe.skipIf(!REDIS_URL)('Read cache with Redis (e2e)', () => {
  let ctx: TestContext;
  let admin: LoggedIn;
  let redis: Redis;
  const mark = `Caché ${Date.now()}`;

  const stops = async (): Promise<Stop[]> =>
    (
      (await ctx.http.get(api(`/stops?q=${encodeURIComponent(mark)}`)).expect(200))
        .body as Paginated<Stop>
    ).data;

  beforeAll(async () => {
    process.env.REDIS_URL = REDIS_URL;
    redis = new Redis(REDIS_URL!);
    ctx = await createTestApp();
    admin = await login(ctx, (await createUser(ctx.prisma, 'ADMIN')).email);
    await vi.waitFor(
      async () => expect((await ctx.http.get(api('/health'))).body.cache).toBe('ok'),
      { timeout: 5_000 },
    );
  });

  afterAll(async () => {
    process.env.REDIS_URL = '';
    redis.disconnect();
    await ctx.app.close();
  });

  it('serves the saved stops until someone edits one through the API', async () => {
    const created = await ctx.http
      .post(api('/stops'))
      .set(admin.auth)
      .send({ name: mark, city: 'Salta', province: 'Salta' })
      .expect(201);
    const id = created.body.id as string;
    expect((await stops()).map((s) => s.city)).toEqual(['Salta']);

    await ctx.prisma.stop.update({ where: { id }, data: { city: 'Jujuy' } });
    expect((await stops()).map((s) => s.city)).toEqual(['Salta']);
    // The back office never reads a copy.
    const staff = await ctx.http
      .get(api(`/stops?q=${encodeURIComponent(mark)}`))
      .set(admin.auth)
      .expect(200);
    expect((staff.body as Paginated<Stop>).data[0]!.city).toBe('Jujuy');

    await ctx.http
      .patch(api(`/stops/${id}`))
      .set(admin.auth)
      .send({ city: 'Tilcara' })
      .expect(200);
    expect((await stops()).map((s) => s.city)).toEqual(['Tilcara']);
  });

  it('a new terminal and a new line show up at once', async () => {
    await stops();
    await ctx.http
      .post(api('/terminals'))
      .set(admin.auth)
      .send({ name: `${mark} terminal`, city: 'Salta', province: 'Salta', address: 'Av. 1' })
      .expect(201);
    expect((await stops()).map((s) => s.name)).toContain(`${mark} terminal`);

    const code = `C${Date.now() % 100000}`;
    const lines = async () =>
      ((await ctx.http.get(api(`/lines?q=${code}`)).expect(200)).body as Paginated<Line>).data;
    expect(await lines()).toEqual([]);
    await ctx.http.post(api('/lines')).set(admin.auth).send({ code, name: mark }).expect(201);
    expect((await lines()).map((l) => l.code)).toEqual([code]);
  });

  it('the public company data follows its edits', async () => {
    const settings = {
      legalName: 'Caché SA',
      tradeName: 'Caché',
      taxId: '30-71234567-1',
      seatHoldMinutes: 10,
      cancelMinHours: 24,
      refundPercent: 80,
    };
    const name = async () =>
      (await ctx.http.get(api('/company/public')).expect(200)).body.tradeName as string;
    await ctx.http.put(api('/company')).set(admin.auth).send(settings).expect(200);
    expect(await name()).toBe('Caché');
    await ctx.http
      .put(api('/company'))
      .set(admin.auth)
      .send({ ...settings, tradeName: 'Otra' })
      .expect(200);
    expect(await name()).toBe('Otra');
  });

  it('searches with the saved names and never caches a stop that does not exist', async () => {
    const [stop] = await stops();
    const other = await ctx.prisma.stop.create({
      data: { name: `${mark} b`, city: 'Orán', province: 'Salta' },
    });
    const search = (destination: string) =>
      ctx.http.get(
        api(
          `/search/trips?origin=${stop!.id}&destination=${destination}&date=2027-01-10&passengers=1`,
        ),
      );
    const first = (await search(other.id).expect(200)).body as SearchResult;
    expect(first.destination.name).toBe(`${mark} b`);
    const missing = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await search(missing).expect(404);
    await search(missing).expect(404);
  });

  it('keeps a report for a minute; "no-cache" and the CSV read the database', async () => {
    const sales = vi.spyOn(ctx.app.get(ReportsService), 'sales');
    const path = '/reports/sales?from=2020-01-01&to=2020-01-31';
    const get = (p: string) => ctx.http.get(api(p)).set(admin.auth);
    const first = await get(path).expect(200);
    expect((await get(path).expect(200)).body).toEqual(first.body);
    expect(sales).toHaveBeenCalledTimes(1);

    await get(path).set('Cache-Control', 'no-cache').expect(200);
    expect(sales).toHaveBeenCalledTimes(2);
    await get('/reports/sales/export.csv?from=2020-01-01&to=2020-01-31').expect(200);
    expect(sales).toHaveBeenCalledTimes(3);

    // A seller asks for the same range and gets the figures of the branch, not the saved ones.
    const seller = await createUser(ctx.prisma, 'SELLER');
    const session = await login(ctx, seller.email);
    const own = await ctx.http.get(api(path)).set(session.auth).expect(200);
    expect(own.body.branchName).toBeTruthy();
    expect(first.body.branchName).toBeNull();
    const [key] = await redis.keys('boleteria:reports:*:sales:all:*');
    expect(await redis.ttl(key!)).toBeLessThanOrEqual(60);
    sales.mockRestore();
  });

  it('asks OSRM once for the same two points', async () => {
    const answer = {
      code: 'Ok',
      routes: [{ geometry: { coordinates: [[-65.4, -24.8], [-65.3, -24.2]] } }], // prettier-ignore
    };
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(Response.json(answer)));
    const osrm = ctx.app.get(OsrmService);
    const from: [number, number] = [-24.8 - Math.random(), -65.4];
    const road = await osrm.road(from, [-24.2, -65.3]);
    expect(await osrm.road(from, [-24.2, -65.3])).toEqual(road);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockRestore();
  });

  it('a new connection starts with new versions, so nothing old is served', async () => {
    const load = vi.fn().mockResolvedValueOnce('old').mockResolvedValue('new');
    const cache = ctx.app.get(CacheService);
    const read = () => cache.wrap('network', `restart-${mark}`, load);
    expect(await read()).toBe('old');
    expect(await read()).toBe('old');
    // Drops the API's connection: every other client of the tests' database.
    const clients = String(await redis.client('LIST')).split('\n');
    for (const line of clients) {
      const id = /^id=(\d+)/.exec(line)?.[1];
      if (id && line.includes(' db=1 ') && !line.includes('cmd=client')) {
        await redis.client('KILL', 'ID', id);
      }
    }
    // Without Redis it still answers, from the source.
    expect(await read()).toBe('new');
    await vi.waitFor(async () => expect(await cache.status()).toBe('ok'), { timeout: 5_000 });
    expect(await read()).toBe('new');
  });
});
