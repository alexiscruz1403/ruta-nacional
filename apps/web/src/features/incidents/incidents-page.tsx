'use client';

import { type Incident, type IncidentFilter } from '@boleteria/shared';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { SidePanel } from '@/components/ui/side-panel';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import {
  IncidentBody,
  IncidentStatusTag,
  ResolveButton,
  incidentFacts,
} from '@/features/trip-control/incident-parts';
import { LIVE_REFRESH_MS } from '@/lib/live';
import { INCIDENTS_KEY, useIncidents } from '@/features/trip-control/trip-control-api';
import { describeDeparture, formatDateTime } from '@/lib/format';

const LIMIT = 20;
type Filter = IncidentFilter | 'all';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'open', label: 'Abiertas' },
  { value: 'resolved', label: 'Resueltas' },
  { value: 'all', label: 'Todas' },
];

const tripText = (i: Incident) =>
  `${describeDeparture(i.trip.lineCode, i.trip.departureAt)}${
    i.trip.origin && i.trip.destination ? `, ${i.trip.origin} a ${i.trip.destination}` : ''
  }`;

const col = columnHelper<Incident>();
const columns: TableColumn<Incident>[] = col.columns([
  col.display({
    id: 'incident',
    header: 'Incidencia',
    cell: ({ row: { original: i } }) => (
      <div className="max-w-[420px] min-w-[200px]">
        <p className="font-semibold">{incidentFacts(i)}</p>
        <p className="line-clamp-2 text-[13px] text-ink-3">{i.description}</p>
      </div>
    ),
  }),
  col.display({
    id: 'trip',
    header: 'Viaje',
    cell: ({ row: { original: i } }) => (
      <div className="min-w-[160px]">
        <p>{describeDeparture(i.trip.lineCode, i.trip.departureAt)}</p>
        {i.trip.origin && i.trip.destination ? (
          <p className="text-[13px] text-ink-3">{`${i.trip.origin} a ${i.trip.destination}`}</p>
        ) : null}
      </div>
    ),
  }),
  col.accessor('createdAt', {
    header: 'Reportada',
    cell: (c) => (
      <div>
        <p className="tabular">{formatDateTime(c.getValue())}</p>
        <p className="text-[13px] text-ink-3">{c.row.original.reportedBy.fullName}</p>
      </div>
    ),
  }),
  col.display({
    id: 'status',
    header: 'Estado',
    cell: ({ row: { original: i } }) => (
      <div className="flex flex-wrap items-center gap-2">
        <IncidentStatusTag incident={i} />
        <ResolveButton incident={i} />
      </div>
    ),
  }),
]);

/** `/admin/incidencias` (docs/DESIGN.md §6.2): every trip's incidents, open ones first. */
export function IncidentsPage() {
  const [filter, setFilter] = useState<Filter>('open');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const query = useIncidents(
    { status: filter === 'all' ? undefined : filter, page, limit: LIMIT },
    { refetchInterval: LIVE_REFRESH_MS },
  );
  const selected = query.data?.data.find((i) => i.id === openId) ?? null;
  const open = query.data?.openCount ?? 0;

  return (
    <>
      <PageHeader
        refresh={[INCIDENTS_KEY]}
        title="Incidencias"
        description={
          open === 0
            ? 'No hay incidencias abiertas.'
            : open === 1
              ? 'Hay 1 incidencia abierta.'
              : `Hay ${open} incidencias abiertas.`
        }
      />
      <Sheet>
        <div className="border-b border-rule px-5 py-3">
          <Segmented
            label="Estado"
            value={filter}
            options={FILTERS}
            onChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
          />
        </div>
        {query.isPending ? (
          <TableSkeleton columns={4} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState title={filter === 'open' ? 'Todo en orden' : 'Sin incidencias'}>
            {filter === 'open'
              ? 'Cuando un conductor reporte algo, aparece acá.'
              : 'No hay incidencias para mostrar.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Incident>
              caption="Incidencias"
              columns={columns}
              data={query.data.data}
              getRowId={(i) => i.id}
              onRowClick={(i) => setOpenId(i.id)}
              renderCard={(i) => (
                <DataCard
                  title={incidentFacts(i)}
                  subtitle={tripText(i)}
                  status={<IncidentStatusTag incident={i} />}
                  meta={formatDateTime(i.createdAt)}
                />
              )}
            />
            <Paginator
              page={page}
              limit={LIMIT}
              total={query.data.meta.total}
              onPageChange={setPage}
            />
          </>
        )}
      </Sheet>

      <SidePanel
        open={selected !== null}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={selected ? incidentFacts(selected) : 'Incidencia'}
        description={selected ? tripText(selected) : undefined}
        footer={
          selected ? (
            <>
              <Button asChild variant="line">
                <Link href={`/admin/viajes/${selected.trip.id}`}>Ver el viaje</Link>
              </Button>
              <ResolveButton incident={selected} />
            </>
          ) : null
        }
      >
        {selected ? (
          <div className="flex flex-col gap-4">
            <IncidentStatusTag incident={selected} />
            <IncidentBody incident={selected} />
          </div>
        ) : null}
      </SidePanel>
    </>
  );
}
