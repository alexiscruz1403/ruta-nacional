'use client';

import { type TripPassenger, type TripPassengers } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { DataCard, DataTable, type TableColumn, columnHelper } from '@/components/ui/data-table';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { passengerName } from '@/features/driver/passenger-filter';
import { api } from '@/lib/api-client';
import { formatTime, plural } from '@/lib/format';
import { BoardingStatusTag } from './trip-tags';

const col = columnHelper<TripPassenger>();
const columns: TableColumn<TripPassenger>[] = [
  col.accessor('seatNumber', {
    header: 'Asiento',
    cell: (c) => <span className="font-display text-[18px] font-bold tabular">{c.getValue()}</span>,
  }),
  col.display({
    id: 'passenger',
    header: 'Pasajero',
    cell: ({ row: { original: p } }) => (
      <span className="flex flex-col">
        <span className="font-semibold">{passengerName(p)}</span>
        {p.docNumber ? (
          <span className="text-[13px] text-ink-3">
            {p.docType} {p.docNumber}
          </span>
        ) : null}
      </span>
    ),
  }),
  col.display({
    id: 'segment',
    header: 'Tramo',
    cell: ({ row: { original: p } }) => `${p.origin} a ${p.destination}`,
  }),
  col.display({
    id: 'status',
    header: 'Embarque',
    cell: ({ row: { original: p } }) => (
      <span className="flex items-center gap-2">
        <BoardingStatusTag status={p.boardingStatus} />
        {p.boardedAt ? (
          <span className="text-[13px] text-ink-3 tabular">{formatTime(p.boardedAt)}</span>
        ) : null}
      </span>
    ),
  }),
];

function summary(data: TripPassengers): string {
  const { sold, boarded, alighted, noShow } = data.counts;
  return [
    plural(sold, 'pasajero'),
    `${boarded} a bordo`,
    alighted ? `${alighted} ${alighted === 1 ? 'bajó' : 'bajaron'}` : null,
    noShow ? `${noShow} no se ${noShow === 1 ? 'presentó' : 'presentaron'}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * Passengers of the trip and their boarding, read only (admins and operations). A row opens
 * the purchase.
 */
export function TripPassengersSection({ tripId }: { tripId: string }) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ['trip-passengers', tripId],
    queryFn: () => api<TripPassengers>(`/trips/${tripId}/passengers`),
  });

  return (
    <Sheet>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule px-5 py-4">
        <h2 className="h2">Pasajeros</h2>
        {query.data ? <p className="text-[14px] text-ink-2">{summary(query.data)}</p> : null}
      </div>
      {query.isPending ? (
        <TableSkeleton rows={4} columns={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.passengers.length === 0 ? (
        <EmptyState title="Sin pasajeros">
          Todavía no hay boletos confirmados para este viaje.
        </EmptyState>
      ) : (
        <DataTable
          caption="Pasajeros del viaje"
          columns={columns}
          data={query.data.passengers}
          getRowId={(p) => p.code}
          onRowClick={(p) => router.push(`/admin/compras/${p.purchaseCode}`)}
          renderCard={(p) => (
            <DataCard
              title={`${p.seatNumber}. ${passengerName(p)}`}
              subtitle={`${p.origin} a ${p.destination}`}
              status={<BoardingStatusTag status={p.boardingStatus} />}
            />
          )}
        />
      )}
    </Sheet>
  );
}
