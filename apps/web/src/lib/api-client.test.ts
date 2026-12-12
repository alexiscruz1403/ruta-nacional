import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, api, setAccessToken } from './api-client';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const session = (token: string) => ({
  accessToken: token,
  expiresIn: 900,
  user: {
    id: 'u',
    email: 'a@b.co',
    fullName: 'A',
    role: 'ADMIN',
    branchId: null,
    emailVerified: true,
  },
});

describe('api client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    setAccessToken('old');
  });

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  it('sends the access token', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { ok: true }));
    await api('/x');
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer old');
  });

  it('refreshes once for concurrent 401s and retries with the new token', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) return json(200, session('new'));
      const auth = (init?.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new'
        ? json(200, { url })
        : json(401, { statusCode: 401, error: 'Unauthorized', message: 'x' });
    });

    const [a, b] = await Promise.all([api<{ url: string }>('/a'), api<{ url: string }>('/b')]);
    expect(a.url).toContain('/a');
    expect(b.url).toContain('/b');
    const refreshes = fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/auth/refresh'));
    expect(refreshes).toHaveLength(1);
  });

  it('throws the API error body when the refresh fails', async () => {
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/auth/refresh')
        ? json(401, { statusCode: 401, error: 'Unauthorized', message: 'venció' })
        : json(401, { statusCode: 401, error: 'Unauthorized', message: 'Tu sesión venció.' }),
    );
    const error = await api('/x').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect((error as ApiRequestError).message).toBe('Tu sesión venció.');
  });
});
