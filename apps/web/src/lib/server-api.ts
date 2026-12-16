import { type ApiError } from '@boleteria/shared';
import { headers } from 'next/headers';
import { ApiRequestError } from './api-client';

/**
 * Server Components call the API directly (in production, over the Docker network). Read at
 * request time: API_INTERNAL_URL in the container, the dev proxy target otherwise.
 */
function apiOrigin(): string {
  return (
    process.env.API_INTERNAL_URL ||
    process.env.API_PROXY_TARGET ||
    'http://localhost:4001'
  ).replace(/\/+$/, '');
}

/**
 * GET against the API from the server. Forwards the visitor's IP (what Caddy put in
 * X-Forwarded-For) so the per IP rate limit counts visitors, not the web container.
 */
export async function serverApi<T>(path: string, init: { revalidate?: number } = {}): Promise<T> {
  const incoming = await headers();
  const forwarded = incoming.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  let res: Response;
  try {
    res = await fetch(`${apiOrigin()}/api/v1${path}`, {
      headers: {
        Accept: 'application/json',
        ...(forwarded ? { 'X-Forwarded-For': forwarded } : {}),
      },
      ...(init.revalidate === undefined
        ? { cache: 'no-store' as const }
        : { next: { revalidate: init.revalidate } }),
    });
  } catch {
    throw new ApiRequestError(0, {
      statusCode: 0,
      error: 'Network Error',
      message: 'No pudimos conectarnos con el servidor.',
    });
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) {
    const error =
      typeof body === 'object' && body !== null && 'message' in body
        ? (body as ApiError)
        : {
            statusCode: res.status,
            error: res.statusText,
            message: 'Ocurrió un error inesperado.',
          };
    throw new ApiRequestError(res.status, error);
  }
  return body as T;
}
