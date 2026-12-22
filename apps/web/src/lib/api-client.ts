import { type ApiError, type AuthSession } from '@boleteria/shared';
import { connection } from './offline/online';

/** Same origin: Caddy (production) or the Next rewrites (development) forward /api to NestJS. */
export const API_BASE = '/api/v1';

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly body: ApiError,
  ) {
    super(body.message);
    this.name = 'ApiRequestError';
  }
}

/** The refresh could not reach the API (no signal): the session may still be valid. */
export class OfflineError extends Error {
  constructor() {
    super('Sin conexión');
    this.name = 'OfflineError';
  }
}

/** The request ended without an answer: no signal, or a network without internet. */
export const isNetworkError = (error: unknown): boolean =>
  error instanceof ApiRequestError && error.status === 0;

/** fetch that tells the connection state whether the API answered. */
async function reach(input: string, init: RequestInit): Promise<Response> {
  try {
    const res = await fetch(input, init);
    connection().answered();
    return res;
  } catch (error) {
    // Cancelled by the app: says nothing about the connection.
    if (!init.signal?.aborted) connection().failed();
    throw error;
  }
}

/**
 * Access token kept in memory only (SPEC §12). The refresh token lives in an httpOnly cookie
 * the browser sends to /api/v1/auth by itself.
 */
let accessToken: string | null = null;
/**
 * The last refresh got no answer, so the session is not confirmed: the next request renews it
 * first. Without its token the API would answer 401, or 404 for a purchase it would show.
 */
let unconfirmed = false;
let refreshing: Promise<AuthSession | null> | null = null;
const listeners = new Set<(session: AuthSession | null) => void>();

export function setAccessToken(token: string | null): void {
  accessToken = token;
  unconfirmed = false;
}

/** Current access token, for the Socket.IO handshake. */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Notified on every refresh result, so the auth context stays in sync. */
export function onSessionChange(listener: (session: AuthSession | null) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Renews the access token. Concurrent callers share one request: two refreshes in parallel
 * would reuse the same rotating token and the API would close the session. Rejects with
 * OfflineError when the API cannot be reached.
 */
export function refreshSession(): Promise<AuthSession | null> {
  refreshing ??= (async () => {
    try {
      const res = await reach(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const session = res.ok ? ((await res.json()) as AuthSession) : null;
      setAccessToken(session?.accessToken ?? null);
      for (const listener of listeners) listener(session);
      return session;
    } catch {
      // No answer at all: unlike a 401, this says nothing about the session.
      unconfirmed = true;
      throw new OfflineError();
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export interface ApiOptions extends Omit<RequestInit, 'body'> {
  /** Serialized as JSON. */
  json?: unknown;
  /** Skip the automatic refresh on 401 (auth endpoints). */
  noRefresh?: boolean;
}

/**
 * Raw response from the API, with the access token and one automatic refresh on 401. Errors
 * (status >= 400) are thrown as ApiRequestError.
 */
export async function apiResponse(path: string, options: ApiOptions = {}): Promise<Response> {
  const { json, noRefresh, ...init } = options;
  const send = () =>
    reach(`${API_BASE}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...init.headers,
      },
      body: json === undefined ? undefined : JSON.stringify(json),
      credentials: 'include',
    });

  let res: Response;
  try {
    if (unconfirmed && !noRefresh) await refreshSession();
    res = await send();
    if (res.status === 401 && !noRefresh && accessToken) {
      const session = await refreshSession();
      if (session) res = await send();
    }
  } catch {
    throw new ApiRequestError(0, {
      statusCode: 0,
      error: 'Network Error',
      message: 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.',
    });
  }
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => undefined);
    throw new ApiRequestError(res.status, toApiError(res, body));
  }
  return res;
}

/** Typed fetch against the API (JSON in and out). */
export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const res = await apiResponse(path, options);
  const body: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  return body as T;
}

function toApiError(res: Response, body: unknown): ApiError {
  if (typeof body === 'object' && body !== null && 'message' in body && 'statusCode' in body) {
    return body as ApiError;
  }
  return {
    statusCode: res.status,
    error: res.statusText,
    message: 'Ocurrió un error inesperado. Probá de nuevo en unos minutos.',
  };
}

/** Query string from an object, skipping empty values. */
export function toQuery(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : '';
}
