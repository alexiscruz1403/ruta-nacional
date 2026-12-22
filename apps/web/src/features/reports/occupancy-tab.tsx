'use client';

import {
  type LineOccupancyRow,
  type Paginated,
  type ReportRange,
  type TripOccupancyRow,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { useRouter } from 'next/navigation';
import { HBars } from '@/components/charts/hbars';
import { DataCard, DataTable, Paginator, columnHelper } from '@/components/ui/data-table';
import { Meter } from '@/components/ui/meter';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { TripStatusTag } from '@/features/trips/trip-tags';
import { toQuery } from '@/lib/api-client';
import { formatCount, formatDateTime, plural } from '@/lib/format';
import { fetchReport } from './report-query';
import { type ReportFilters } from './report-filters';
import { formatPercent } from './report-format';

const LIMIT = 20;

const lineCol = columnHelper<LineOccupancyRow>();
const lineColumns = [
  lineCol.accessor('lineCode', {
    header: 'Línea',
    cell: (c) => (
      <span>
        <span className="block font-display text-[20px] font-bold">{c.getValue()}</span>
        <span className="block text-[13px] text-ink-3">{c.row.original.lineName}</span>
      </span>
    ),
  }),
  lineCol.accessor('trips', {
    header: () => <span className="block text-right">Viajes</span>,
    cell: (c) => <span className="tabular block text-right">{formatCount(c.getValue())}</span>,
  }),
  lineCol.accessor('tickets', {
    header: () => <span className="block text-right">Boletos</span>,
    cell: (c) => <span className="tabular block text-right">{formatCount(c.getValue())}</span>,
  }),
  lineCol.accessor('average', {
    header: 'Ocupación',
    cell: (c) => <Meter value={c.getValue()} label={`Ocupación de ${c.row.original.lineCode}`} />,
  }),
  lineCol.accessor('peak', {
    header: 'Pico promedio',
    cell: (c) => <Meter value={c.getValue()} label={`Pico de ${c.row.original.lineCode}`} />,
  }),
];

const tripCol = columnHelper<TripOccupancyRow>();
const tripColumns = [
  tripCol.accessor('departureAt', {
    header: 'Salida',
    cell: (c) => <span className="tabular whitespace-nowrap">{formatDateTime(c.getValue())}</span>,
  }),
  tripCol.accessor('lineCode', {
    header: 'Viaje',
    cell: (c) => (
      <span className="whitespace-nowrap">
        <span className="font-display text-[18px] font-bold">{c.getValue()}</span>{' '}
        <span className="text-ink-2">{c.row.original.routeName}</span>
      </span>
    ),
  }),
  tripCol.accessor('status', {
    header: 'Estado',
    cell: (c) => <TripStatusTag status={c.getValue()} />,
  }),
  tripCol.accessor('tickets', {
    header: () => <span className="block text-right">Boletos</span>,
    cell: (c) => (
      <span className="tabular block text-right">
        {c.getValue()}
        <span className="text-ink-3"> / {c.row.original.capacity}</span>
      </span>
    ),
  }),
  tripCol.accessor('average', {
    header: 'Ocupación',
    cell: (c) => <Meter value={c.getValue()} label="Ocupación del viaje" />,
  }),
  tripCol.accessor('peak', {
    header: 'Pico',
    cell: (c) => <Meter value={c.getValue()} label="Pico del viaje" />,
  }),
];

/** RF33 and RF34: occupancy by line in the period and by trip, weighted by segment. */
export function OccupancyTab({ filters }: { filters: ReportFilters }) {
  const router = useRouter();
  const range: ReportRange = { from: filters.from, to: filters.to };
  const page = Number(filters.search.get('pagina') ?? 1) || 1;

  const lines = useQuery({
    queryKey: ['reports', 'occupancy', 'lines', range],
    queryFn: fetchReport<ReportRange & { rows: LineOccupancyRow[] }>(
      `/reports/occupancy/lines${toQuery({ ...range })}`,
    ),
    placeholderData: keepPreviousOnline,
  });
  const tripParams = { ...range, lineId: filters.lineId, page, limit: LIMIT };
  const trips = useQuery({
    queryKey: ['reports', 'occupancy', 'trips', tripParams],
    queryFn: fetchReport<Paginated<TripOccupancyRow>>(
      `/reports/occupancy/trips${toQuery(tripParams)}`,
    ),
    placeholderData: keepPreviousOnline,
  });

  const lineRows = (lines.data?.rows ?? []).filter(
    (l) => !filters.lineId || l.lineId === filters.lineId,
  );

  return (
    <div className="flex flex-col gap-6">
      <Sheet>
        <h2 className="h2 border-b border-rule px-5 py-4">Por línea</h2>
        {lines.isPending ? (
          <TableSkeleton columns={5} rows={4} />
        ) : lines.isError ? (
          <ErrorState error={lines.error} onRetry={() => void lines.refetch()} />
        ) : lineRows.length === 0 ? (
          <EmptyState title="Sin viajes en el período">
            No hay viajes con vehículo asignado entre esas fechas.
          </EmptyState>
        ) : (
          <>
            <div className="border-b border-rule px-5 py-4">
              <HBars
                name="Ocupación"
                max={1}
                format={formatPercent}
                ariaLabel={`Ocupación por línea: ${lineRows
                  .map((l) => `${l.lineCode} ${formatPercent(l.average)}`)
                  .join(', ')}`}
                data={lineRows.map((l) => ({ label: l.lineCode, value: l.average }))}
              />
            </div>
            <DataTable
              caption="Ocupación por línea"
              columns={lineColumns}
              data={lineRows}
              getRowId={(r) => r.lineId}
              onRowClick={(r) => filters.setParams({ linea: r.lineId })}
              renderCard={(r) => (
                <DataCard
                  title={`${r.lineCode} ${r.lineName}`}
                  subtitle={`${plural(r.trips, 'viaje')}, ${plural(r.tickets, 'boleto')}`}
                  status={<Meter value={r.average} label={`Ocupación de ${r.lineCode}`} />}
                />
              )}
            />
          </>
        )}
      </Sheet>

      <Sheet>
        <h2 className="h2 border-b border-rule px-5 py-4">Por viaje</h2>
        {trips.isPending ? (
          <TableSkeleton columns={6} />
        ) : trips.isError ? (
          <ErrorState error={trips.error} onRetry={() => void trips.refetch()} />
        ) : trips.data.data.length === 0 ? (
          <EmptyState title="Sin viajes en el período">
            Probá con otro rango de fechas o con otra línea.
          </EmptyState>
        ) : (
          <>
            <DataTable
              caption="Ocupación por viaje"
              columns={tripColumns}
              data={trips.data.data}
              getRowId={(r) => r.tripId}
              onRowClick={(r) => router.push(`/admin/viajes/${r.tripId}`)}
              renderCard={(r) => (
                <DataCard
                  title={`${r.lineCode} ${formatDateTime(r.departureAt)}`}
                  subtitle={r.routeName}
                  status={<Meter value={r.average} label="Ocupación del viaje" />}
                  meta={`${r.tickets} / ${r.capacity}`}
                />
              )}
            />
            <Paginator
              page={page}
              limit={LIMIT}
              total={trips.data.meta.total}
              onPageChange={(p) => filters.setParams({ pagina: String(p) }, true)}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}
