import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type TestContext, createTestApp } from './fixtures';

describe('Health and error format (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('GET /api/v1/health reports the API and the database as ok', async () => {
    const res = await ctx.http.get('/api/v1/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'ok', cache: 'off' });
    expect(typeof res.body.uptime).toBe('number');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('the test database has the required extensions', async () => {
    const rows = await ctx.prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('btree_gist', 'citext', 'pg_trgm')`;
    expect(rows.map((r) => r.extname).sort()).toEqual(['btree_gist', 'citext', 'pg_trgm']);
  });

  it('unknown routes answer with the standard error body', async () => {
    const res = await ctx.http.get('/api/v1/does-not-exist').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
    expect(typeof res.body.message).toBe('string');
  });
});
