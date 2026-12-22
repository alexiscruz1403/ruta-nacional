import { type UseStore, createStore, del, entries, get, set } from 'idb-keyval';

/** One IndexedDB database per kind of data, so clearing one never touches the others. */
let stores: Record<'tickets' | 'queries' | 'queue', UseStore> | null = null;

function storeOf(name: 'tickets' | 'queries' | 'queue'): UseStore {
  stores ??= {
    tickets: createStore('boleteria-tickets', 'kv'),
    queries: createStore('boleteria-queries', 'kv'),
    queue: createStore('boleteria-queue', 'kv'),
  };
  return stores[name];
}

/** Key-value access to one of the stores; every call fails soft (private mode, no IndexedDB). */
export function offlineStore(name: 'tickets' | 'queries' | 'queue') {
  return {
    get: <T>(key: string) => get<T>(key, storeOf(name)).catch(() => undefined),
    set: (key: string, value: unknown) => set(key, value, storeOf(name)).catch(() => undefined),
    entries: <T>() => entries<string, T>(storeOf(name)).catch((): [string, T][] => []),
    del: (key: string) => del(key, storeOf(name)).catch(() => undefined),
  };
}
