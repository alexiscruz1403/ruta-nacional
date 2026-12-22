'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CloudOff, RefreshCw } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useOnline } from '@/lib/offline/online';
import { cn } from '@/lib/utils';

/** Long enough to read that the connection is back. */
const MIN_SYNC_MS = 2_000;

/**
 * Strip under the header (docs/DESIGN.md §8) of the public site and the back office: says there
 * is no signal and, when it is back, brings everything on screen up to date. The driver app has
 * its own, with the queue of actions.
 */
export function ConnectionBanner({ className }: { className?: string }) {
  const online = useOnline();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [syncing, setSyncing] = useState(false);
  // The results of a search are rendered on the server, out of React Query.
  const refreshPage = useRef<() => void>(() => undefined);
  useEffect(() => {
    refreshPage.current = () => {
      if (pathname === '/buscar') router.refresh();
    };
  });

  // Set while offline, so the first render with signal already shows it is updating.
  if (!online && !syncing) setSyncing(true);

  useEffect(() => {
    if (!syncing || !online) return;
    let current = true;
    refreshPage.current();
    void Promise.allSettled([
      // Not cancelling: the queries that were waiting are already on their way.
      queryClient.invalidateQueries({}, { cancelRefetch: false }),
      new Promise((resolve) => setTimeout(resolve, MIN_SYNC_MS)),
    ]).then(() => {
      if (current) setSyncing(false);
    });
    return () => {
      current = false;
    };
  }, [syncing, online, queryClient]);

  const visible = !online || syncing;
  return (
    // Always there: a live region that appears with its text is not announced.
    <div role="status" className={cn('sticky', className)}>
      {visible ? (
        <p
          data-testid="connection-banner"
          className="flex items-center justify-center gap-2 border-b border-warn bg-warn-t px-4 py-2 text-[15px] text-ink"
        >
          {online ? (
            <RefreshCw aria-hidden className="size-4 shrink-0 animate-spin" />
          ) : (
            <CloudOff aria-hidden className="size-4 shrink-0" />
          )}
          {online ? (
            <span className="font-semibold">Conexión recuperada. Actualizando los datos…</span>
          ) : (
            <span>
              <b>Sin conexión.</b> Ves los últimos datos guardados. Para hacer cambios necesitás
              señal.
            </span>
          )}
        </p>
      ) : null}
    </div>
  );
}
