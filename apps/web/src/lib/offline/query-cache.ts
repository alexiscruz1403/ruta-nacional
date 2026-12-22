import { type AuthUser, type Role, isBackofficeRole } from '@boleteria/shared';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { type QueryClient, type QueryKey } from '@tanstack/react-query';
import { persistQueryClient } from '@tanstack/react-query-persist-client';
import { offlineStore } from './storage';

const DAY = 24 * 60 * 60_000;
const KEY = 'saved';

/** What the driver needs on the road: the trips, each trip, its passengers and timeline. */
const DRIVER_QUERIES = new Set([
  'driver-trips',
  'trips',
  'trip-passengers',
  'trip-timeline',
  'trip-incidents',
]);
const CUSTOMER_QUERIES = new Set(['purchases', 'purchase']);
/** Only useful fresh: free seats, prices and what can be assigned right now. */
const NEVER_SAVED = new Set([
  'trip-seats',
  'search-trips',
  'simulator',
  'verify',
  'generate-preview',
  'assignment-options',
]);

/** Whether a query is kept on the device for someone with `role`. */
export function isSaved(role: Role, key: QueryKey): boolean {
  const name = String(key[0]);
  if (role === 'DRIVER') return DRIVER_QUERIES.has(name);
  if (isBackofficeRole(role)) return !key.some((part) => NEVER_SAVED.has(String(part)));
  return CUSTOMER_QUERIES.has(name);
}

/** The staff's copy holds passengers' data: a day at most. */
const maxAge = (role: Role) => (role === 'CUSTOMER' ? 7 * DAY : DAY);

/** Off after signing out, so a write still waiting (throttled) does not bring the copy back. */
let saving = false;

const persister = createAsyncStoragePersister({
  storage: {
    getItem: (key) =>
      offlineStore('queries')
        .get<string>(key)
        .then((v) => v ?? null),
    setItem: async (key, value) => {
      if (saving) await offlineStore('queries').set(key, value);
    },
    removeItem: (key) => offlineStore('queries').del(key),
  },
  key: KEY,
  throttleTime: 1000,
});

/**
 * Keeps what the user saw in IndexedDB and restores it on load, so the app opens with the last
 * copy when there is no signal. Per user: another one signing in on the device gets nothing.
 * Returns the function that stops saving.
 */
export function persistQueries(queryClient: QueryClient, user: AuthUser): () => void {
  saving = true;
  const [unsubscribe] = persistQueryClient({
    queryClient,
    persister,
    maxAge: maxAge(user.role),
    buster: `${user.id}:${user.role}`,
    dehydrateOptions: {
      shouldDehydrateQuery: (q) => q.state.status === 'success' && isSaved(user.role, q.queryKey),
    },
  });
  return unsubscribe;
}

/** Forgets the saved copy (signing out). */
export async function clearSavedQueries(): Promise<void> {
  saving = false;
  // 'driver' is the key of older versions.
  await Promise.all([KEY, 'driver'].map((key) => offlineStore('queries').del(key)));
}
