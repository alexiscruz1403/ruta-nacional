'use client';

import { type AuditLogEntry } from '@boleteria/shared';
import { type UseQueryResult } from '@tanstack/react-query';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { formatDateTime } from '@/lib/format';
import { describeAudit } from './catalog';
import { usePurchaseHistory, useTripHistory } from './audit-api';

/**
 * Historial (docs/DESIGN.md §6.2, detail of a trip or a purchase): a timeline of what people
 * and automatic processes did, oldest first, in natural language.
 */
function HistorySection({
  query,
  empty,
}: {
  query: UseQueryResult<AuditLogEntry[]>;
  empty: string;
}) {
  return (
    <Sheet>
      <h2 className="h2 border-b border-rule px-5 py-4">Historial</h2>
      {query.isPending ? (
        <TableSkeleton rows={2} columns={1} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState title="Sin movimientos">{empty}</EmptyState>
      ) : (
        <ol className="flex flex-col px-5 py-4">
          {query.data.map((entry, i) => {
            const s = describeAudit(entry);
            const last = i === query.data.length - 1;
            return (
              <li key={entry.id} className="relative flex gap-4 pb-5 last:pb-0">
                {/* Rail of the timeline: a dot per entry joined by a line. */}
                <span aria-hidden className="relative flex w-3 shrink-0 justify-center">
                  <span className="mt-1.5 size-2.5 rounded-full border-2 border-ink-3 bg-paper" />
                  {last ? null : <span className="absolute top-4 bottom-[-4px] w-px bg-rule-2" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{s.what}</p>
                  <p className="text-[13px] text-ink-3">
                    {s.who}, <span className="tabular">{formatDateTime(entry.createdAt)}</span>
                  </p>
                  {s.details.length ? (
                    <p className="mt-1 text-[14px] text-ink-2 [overflow-wrap:anywhere]">
                      {s.details.join(' ')}
                    </p>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Sheet>
  );
}

export function PurchaseHistorySection({ code }: { code: string }) {
  return (
    <HistorySection
      query={usePurchaseHistory(code)}
      empty="Los pagos, cancelaciones y reintegros de la compra aparecen acá."
    />
  );
}

export function TripHistorySection({ tripId }: { tripId: string }) {
  return (
    <HistorySection
      query={useTripHistory(tripId)}
      empty="Las asignaciones, el inicio, el fin o la cancelación del viaje aparecen acá."
    />
  );
}
