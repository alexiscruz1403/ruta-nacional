import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { type QueryClient } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { offlineStore } from './storage';

/** What the driver needs on the road: the trips, each trip, its passengers and timeline. */
const DRIVER_QUERIES = new Set([
  'driver-trips',
  'trips',
  'trip-passengers',
  'trip-timeline',
  'trip-incidents',
]);
const DAY = 24 * 60 * 60_000;

const persister = createAsyncStoragePersister({
  storage: {
    getItem: (key) =>
      offlineStore('queries')
        .get<string>(key)
        .then((v) => v ?? null),
    setItem: (key, value) => offlineStore('queries').set(key, value),
    removeItem: (key) => offlineStore('queries').del(key),
  },
  key: 'driver',
  throttleTime: 1000,
});

/**
 * Keeps the driver's data in IndexedDB and restores it on load, so the app opens with the last
 * copy when there is no signal. Per driver: another one signing in on the device gets nothing.
 * Returns the function that stops saving.
 */
export function persistDriverQueries(queryClient: QueryClient, userId: string): () => void {
  const [unsubscribe] = persistQueryClient({
    queryClient,
    persister,
    maxAge: DAY,
    buster: userId,
    dehydrateOptions: {
      shouldDehydrateQuery: (q) =>
        q.state.status === 'success' && DRIVER_QUERIES.has(String(q.queryKey[0])),
    },
  });
  return unsubscribe;
}

/** Forgets the saved copy (signing out). */
export function clearDriverQueries(): Promise<void> {
  return offlineStore('queries').del('driver');
}
