import { type QueryFunctionContext } from '@tanstack/react-query';
import { api } from '@/lib/api-client';

/**
 * The API keeps each report for a minute. Asking again for the one already on screen
 * ("Actualizar") skips that copy.
 */
export const fetchReport =
  <T>(path: string) =>
  ({ client, queryKey }: QueryFunctionContext): Promise<T> =>
    api<T>(path, {
      headers:
        client.getQueryData(queryKey) === undefined ? undefined : { 'Cache-Control': 'no-cache' },
    });
