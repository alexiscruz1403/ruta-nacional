'use client';

import { CircleAlert, RotateCw } from 'lucide-react';
import { type ReactNode } from 'react';
import { ApiRequestError } from '@/lib/api-client';
import { useOnline } from '@/lib/offline/online';
import { Button } from './button';

/** Empty route strip: the system's signature, dimmed (docs/DESIGN.md §8). */
function EmptyStrip() {
  return (
    <div aria-hidden className="flex w-40 items-center gap-0 opacity-40">
      <span className="size-3 rounded-full border-2 border-ink-3" />
      <span className="h-0.5 flex-1 bg-ink-3" />
      <span className="size-2 rounded-full bg-ink-3" />
      <span className="h-0.5 flex-1 bg-ink-3" />
      <span className="size-3 rounded-full border-2 border-ink-3" />
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <EmptyStrip />
      <h2 className="h2 mt-2">{title}</h2>
      <p className="max-w-[52ch] text-ink-2">{children}</p>
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry(): void }) {
  const status = error instanceof ApiRequestError ? error.status : undefined;
  const cause =
    error instanceof ApiRequestError
      ? error.message
      : 'Algo falló al pedir los datos. Revisá tu conexión.';
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <CircleAlert aria-hidden className="size-6 text-bad" />
      <h2 className="h2">No pudimos cargar los datos</h2>
      <p className="max-w-[52ch] text-ink-2">
        {cause}
        {status ? <span className="text-ink-3"> (código {status})</span> : null}
      </p>
      <Button variant="line" onClick={onRetry}>
        <RotateCw aria-hidden />
        Reintentar
      </Button>
    </div>
  );
}

/**
 * Around every skeleton: without signal what it waits for never arrives, so it says there is no
 * copy on the device. Delayed like the skeletons, while the saved data is being read.
 */
export function WhileOnline({ children }: { children: ReactNode }) {
  if (useOnline()) return children;
  return (
    <div className="skeleton-delay">
      <EmptyState title="Sin conexión">
        Esto todavía no está guardado en este dispositivo. Cuando vuelva la señal, se carga solo.
      </EmptyState>
    </div>
  );
}

/**
 * Rows of a table (cards on mobile). Like every skeleton it paints only if loading lasts more
 * than 300 ms (docs/DESIGN.md §8).
 */
export function TableSkeleton({ rows = 6, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <WhileOnline>
      <div aria-busy="true" aria-label="Cargando" className="skeleton-delay p-4">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="border-b border-rule py-3 last:border-0">
            {/* Mobile: card shaped blocks, like the cards DataTable renders there. */}
            <div className="flex items-start justify-between gap-4 md:hidden">
              <div className="flex flex-1 flex-col gap-2">
                <div className="skeleton h-4 w-3/5" />
                <div className="skeleton h-3 w-2/5" />
              </div>
              <div className="skeleton h-5 w-16" />
            </div>
            <div className="hidden gap-4 md:flex">
              {Array.from({ length: columns }, (_, c) => (
                <div key={c} className="skeleton h-4 flex-1" />
              ))}
            </div>
          </div>
        ))}
      </div>
    </WhileOnline>
  );
}
