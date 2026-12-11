import { type ApiError } from '@boleteria/shared';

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

/** Typed fetch against the API. Auth and token refresh arrive in stage 1. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...init.headers },
      credentials: 'include',
    });
  } catch {
    throw new ApiRequestError(0, {
      statusCode: 0,
      error: 'Network Error',
      message: 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.',
    });
  }
  const body: unknown = res.status === 204 ? undefined : await res.json().catch(() => undefined);
  if (!res.ok) {
    throw new ApiRequestError(res.status, toApiError(res, body));
  }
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
