'use client';

import { type QueryKey, notifyManager, useIsFetching, useQueryClient } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { useCallback, useSyncExternalStore } from 'react';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from './button';

const matches = (keys: QueryKey[], key: QueryKey) =>
  keys.some((prefix) => prefix.every((part, i) => part === key[i]));

/** Refetches what the screen shows of `keys` (prefixes); `updatedAt` is its oldest data. */
export function useRefresh(keys: QueryKey[]) {
  const client = useQueryClient();
  const refreshing =
    useIsFetching({ type: 'active', predicate: (q) => matches(keys, q.queryKey) }) > 0;
  const subscribe = useCallback(
    (onChange: () => void) => client.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    [client],
  );
  const updatedAt = useSyncExternalStore(
    subscribe,
    () => {
      const times = client
        .getQueryCache()
        .findAll({ type: 'active', predicate: (q) => matches(keys, q.queryKey) })
        .map((q) => q.state.dataUpdatedAt)
        .filter(Boolean);
      return times.length > 0 ? Math.min(...times) : 0;
    },
    () => 0,
  );
  const refresh = () => {
    if (refreshing) return;
    void client.refetchQueries({ type: 'active', predicate: (q) => matches(keys, q.queryKey) });
  };
  return { refresh, refreshing, updatedAt };
}

/** The control itself, for data that does not come from React Query (search results). */
export function RefreshControl({
  refresh,
  refreshing,
  updatedAt,
}: {
  refresh(): void;
  refreshing: boolean;
  updatedAt: number;
}) {
  return (
    <div className="flex items-center gap-2.5">
      {updatedAt ? (
        <span className="text-[13px] whitespace-nowrap text-ink-3 tabular max-sm:sr-only">
          Actualizado {formatTime(new Date(updatedAt).toISOString())}
        </span>
      ) : null}
      {/* Stays enabled while it loads, so the focus is not lost. */}
      <Button
        needsConnection
        variant="line"
        aria-busy={refreshing}
        onClick={refresh}
        title="Actualizar"
      >
        <RefreshCw aria-hidden className={cn(refreshing && 'animate-spin')} />
        <span className="max-sm:sr-only">Actualizar</span>
      </Button>
    </div>
  );
}

export function RefreshButton({ keys }: { keys: QueryKey[] }) {
  return <RefreshControl {...useRefresh(keys)} />;
}
