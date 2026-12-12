import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  TEST_PASSWORD,
  type TestContext,
  cookiePair,
  createTestApp,
  createUser,
  lastMailToken,
  login,
  resetDatabase,
  setCookies,
} from './fixtures';

describe('Auth (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    ctx.mail.outbox.length = 0;
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  it('login → me → refresh → logout', async () => {
    const user = await createUser(ctx.prisma, 'OPERATOR', { email: 'ope@test.com' });
    const session = await login(ctx, 'OPE@test.com');

    expect(session.cookies.some((c) => c.startsWith('bl_refresh=') && /HttpOnly/i.test(c))).toBe(
      true,
    );
    expect(session.cookies.some((c) => c.startsWith('bl_session=OPERATOR'))).toBe(true);

    const me = await ctx.http.get('/api/v1/auth/me').set(session.auth).expect(200);
    expect(me.body).toMatchObject({ id: user.id, role: 'OPERATOR', email: 'ope@test.com' });

    const refreshed = await ctx.http
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookiePair(session.cookies, 'bl_refresh'))
      .expect(200);
    expect(refreshed.body.accessToken).toEqual(expect.any(String));
    const rotated = cookiePair(setCookies(refreshed), 'bl_refresh');
    expect(rotated).not.toBe(cookiePair(session.cookies, 'bl_refresh'));

    await ctx.http.post('/api/v1/auth/logout').set('Cookie', rotated).expect(204);
    await ctx.http.post('/api/v1/auth/refresh').set('Cookie', rotated).expect(401);
  });

  it('rejects wrong passwords and inactive users with the same generic message', async () => {
    await createUser(ctx.prisma, 'ADMIN', { email: 'a@test.com' });
    await createUser(ctx.prisma, 'ADMIN', { email: 'off@test.com', active: false });

    const wrong = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 'a@test.com', password: 'nope-nope' })
      .expect(401);
    const inactive = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 'off@test.com', password: TEST_PASSWORD })
      .expect(401);
    const unknown = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 'ghost@test.com', password: TEST_PASSWORD })
      .expect(401);
    expect(new Set([wrong.body.message, inactive.body.message, unknown.body.message]).size).toBe(1);
  });

  it('reusing a rotated refresh token revokes the whole session family', async () => {
    await createUser(ctx.prisma, 'CUSTOMER', { email: 'c@test.com' });
    const session = await login(ctx, 'c@test.com');
    const first = cookiePair(session.cookies, 'bl_refresh');

    const res = await ctx.http.post('/api/v1/auth/refresh').set('Cookie', first).expect(200);
    const second = cookiePair(setCookies(res), 'bl_refresh');

    await ctx.http.post('/api/v1/auth/refresh').set('Cookie', first).expect(401);
    // The legitimate (newer) token is gone too.
    await ctx.http.post('/api/v1/auth/refresh').set('Cookie', second).expect(401);
  });

  it('requires a token on private routes', async () => {
    const res = await ctx.http.get('/api/v1/auth/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
    await ctx.http.get('/api/v1/auth/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
  });

  it('register signs the customer in and the email link confirms the account', async () => {
    const res = await ctx.http
      .post('/api/v1/auth/register')
      .send({ fullName: 'Ana Gómez', email: 'ana@test.com', password: 'una-clave-larga' })
      .expect(201);
    expect(res.body.user).toMatchObject({ role: 'CUSTOMER', emailVerified: false });
    expect(ctx.mail.outbox).toHaveLength(1);
    expect(ctx.mail.outbox[0]?.to).toBe('ana@test.com');

    const token = lastMailToken(ctx.mail);
    await ctx.http.post('/api/v1/auth/verify-email').send({ token }).expect(204);
    // Single use
    await ctx.http.post('/api/v1/auth/verify-email').send({ token }).expect(401);

    const me = await ctx.http
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${res.body.accessToken}`)
      .expect(200);
    expect(me.body.emailVerified).toBe(true);
  });

  it('register rejects a taken email and invalid data', async () => {
    await createUser(ctx.prisma, 'CUSTOMER', { email: 'dup@test.com' });
    await ctx.http
      .post('/api/v1/auth/register')
      .send({ fullName: 'Dup', email: 'DUP@test.com', password: 'una-clave-larga' })
      .expect(409);
    const bad = await ctx.http
      .post('/api/v1/auth/register')
      .send({ fullName: '', email: 'x', password: '1' })
      .expect(400);
    expect(bad.body.details).toEqual(expect.any(Array));
  });

  it('forgot and reset password close the open sessions', async () => {
    await createUser(ctx.prisma, 'SELLER', { email: 's@test.com' });
    const session = await login(ctx, 's@test.com');

    await ctx.http
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'nadie@test.com' })
      .expect(204);
    expect(ctx.mail.outbox).toHaveLength(0);

    await ctx.http.post('/api/v1/auth/forgot-password').send({ email: 's@test.com' }).expect(204);
    const token = lastMailToken(ctx.mail);
    await ctx.http
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'clave-nueva-123' })
      .expect(204);

    await ctx.http
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookiePair(session.cookies, 'bl_refresh'))
      .expect(401);
    await login(ctx, 's@test.com', 'clave-nueva-123');
    await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 's@test.com', password: TEST_PASSWORD })
      .expect(401);
  });
});
