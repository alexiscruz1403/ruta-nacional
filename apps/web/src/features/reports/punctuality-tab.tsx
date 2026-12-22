'use client';

import {
  ON_TIME_TOLERANCE_MINUTES,
  type PunctualityRow,
  type ReportRange,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { HBars } from '@/components/charts/hbars';
import { DataCard, DataTable, columnHelper } from '@/components/ui/data-table';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { toQuery } from '@/lib/api-client';
import { formatCount, plural } from '@/lib/format';
import { fetchReport } from './report-query';
import { type ReportFilters } from './report-filters';
import { formatMinutes, formatPercent } from './report-format';

const col = columnHelper<PunctualityRow>();
const right = (text: string) => <span className="block text-right">{text}</span>;
const columns = [
  col.accessor('lineCode', {
    header: 'Línea',
    cell: (c) => (
      <span>
        <span className="block font-display text-[20px] font-bold">{c.getValue()}</span>
        <span className="block text-[13px] text-ink-3">{c.row.original.lineName}</span>
      </span>
    ),
  }),
  col.accessor('trips', {
    header: () => right('Viajes'),
    cell: (c) => <span className="tabular block text-right">{formatCount(c.getValue())}</span>,
  }),
  col.accessor('avgArrivalDelay', {
    header: () => right('Demora a la llegada'),
    cell: (c) => (
      <span className="tabular block text-right font-semibold">{formatMinutes(c.getValue())}</span>
    ),
  }),
  col.accessor('avgStopDelay', {
    header: () => right('Demora por parada'),
    cell: (c) => <span className="tabular block text-right">{formatMinutes(c.getValue())}</span>,
  }),
  col.accessor('maxDelay', {
    header: () => right('Máxima'),
    cell: (c) => <span className="tabular block text-right">{formatMinutes(c.getValue())}</span>,
  }),
  col.accessor('onTimeRate', {
    header: () => right('A horario'),
    cell: (c) => <span className="tabular block text-right">{formatPercent(c.getValue())}</span>,
  }),
];

/** RF36: average delay by line, from the stops reached on finished trips. */
export function PunctualityTab({ filters }: { filters: ReportFilters }) {
  const params = { from: filters.from, to: filters.to, lineId: filters.lineId };
  const query = useQuery({
    queryKey: ['reports', 'punctuality', params],
    queryFn: fetchReport<ReportRange & { rows: PunctualityRow[] }>(
      `/reports/punctuality${toQuery(params)}`,
    ),
    placeholderData: keepPreviousOnline,
  });
  const rows = query.data?.rows ?? [];

  return (
    <Sheet>
      <div className="border-b border-rule px-5 py-4">
        <h2 className="h2">Demora promedio por línea</h2>
        <p className="mt-1 text-[14px] text-ink-3">
          De los viajes finalizados. Un viaje está a horario si llega con hasta{' '}
          {ON_TIME_TOLERANCE_MINUTES} minutos de demora; llegar antes cuenta como 0.
        </p>
      </div>
      {query.isPending ? (
        <TableSkeleton columns={6} rows={4} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState title="Sin viajes finalizados">
          No hay viajes finalizados con horarios reales entre esas fechas.
        </EmptyState>
      ) : (
        <>
          <div className="border-b border-rule px-5 py-4">
            <HBars
              name="Demora a la llegada"
              format={formatMinutes}
              ariaLabel={`Demora promedio a la llegada: ${rows
                .map((r) => `${r.lineCode} ${formatMinutes(r.avgArrivalDelay)}`)
                .join(', ')}`}
              data={rows.map((r) => ({ label: r.lineCode, value: r.avgArrivalDelay }))}
            />
          </div>
          <DataTable
            caption="Puntualidad por línea"
            columns={columns}
            data={rows}
            getRowId={(r) => r.lineId}
            renderCard={(r) => (
              <DataCard
                title={`${r.lineCode} ${r.lineName}`}
                subtitle={`${plural(r.trips, 'viaje')}, ${formatPercent(r.onTimeRate)} a horario`}
                meta={formatMinutes(r.avgArrivalDelay)}
              />
            )}
          />
        </>
      )}
    </Sheet>
  );
}
