'use client';

import {
  SALES_GROUP_BY,
  SALES_GROUP_BY_LABELS,
  type SalesGroupBy,
  type SalesReport,
  type SalesRow,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { ChannelBars } from '@/components/charts/stacked-bars';
import { DataCard, DataTable, columnHelper } from '@/components/ui/data-table';
import { Figures } from '@/components/ui/figures';
import { Segmented } from '@/components/ui/segmented';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { toQuery } from '@/lib/api-client';
import { formatCount, formatDate, formatDayMonth, formatDayShort, plural } from '@/lib/format';
import { fetchReport } from './report-query';
import { type ReportFilters } from './report-filters';
import { formatMoney, formatMoneyAxis, moneyValue } from './report-format';

export function salesGroupBy(search: URLSearchParams): SalesGroupBy {
  const value = search.get('agrupar');
  return SALES_GROUP_BY.includes(value as SalesGroupBy) ? (value as SalesGroupBy) : 'day';
}

const col = columnHelper<SalesRow>();
const money = (key: 'online' | 'boxOffice' | 'gross' | 'refunds' | 'net', header: string) =>
  col.accessor(key, {
    header: () => <span className="block text-right">{header}</span>,
    cell: (c) => (
      <span
        className={
          key === 'net'
            ? 'tabular block text-right font-semibold whitespace-nowrap'
            : 'tabular block text-right whitespace-nowrap text-ink-2'
        }
      >
        {formatMoney(c.getValue())}
      </span>
    ),
  });

function columnsFor(groupBy: SalesGroupBy) {
  return [
    col.accessor('label', {
      header: SALES_GROUP_BY_LABELS[groupBy],
      cell: (c) =>
        groupBy === 'day' ? (
          <span className="whitespace-nowrap">{formatDayShort(c.row.original.key)}</span>
        ) : (
          <span className="font-semibold">{c.getValue()}</span>
        ),
    }),
    col.accessor('purchases', {
      header: () => <span className="block text-right">Compras</span>,
      cell: (c) => <span className="tabular block text-right">{formatCount(c.getValue())}</span>,
    }),
    col.accessor('tickets', {
      header: () => <span className="block text-right">Boletos</span>,
      cell: (c) => <span className="tabular block text-right">{formatCount(c.getValue())}</span>,
    }),
    money('online', 'Online'),
    money('boxOffice', 'Ventanilla'),
    money('gross', 'Bruto'),
    money('refunds', 'Reintegros'),
    money('net', 'Neto'),
  ];
}

/** RF35: sales by day, line, channel or branch, gross, refunds and net. */
export function SalesTab({ filters }: { filters: ReportFilters }) {
  const groupBy = salesGroupBy(filters.search);
  const params = { from: filters.from, to: filters.to, groupBy, lineId: filters.lineId };
  const query = useQuery({
    queryKey: ['reports', 'sales', params],
    queryFn: fetchReport<SalesReport>(`/reports/sales${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });
  const report = query.data;
  const label = (r: SalesRow) => (groupBy === 'day' ? formatDayMonth(r.key) : r.label);

  return (
    <div className="flex flex-col gap-6">
      {report ? (
        <Figures
          items={[
            { label: 'Neto', value: formatMoney(report.totals.net) },
            { label: 'Bruto', value: formatMoney(report.totals.gross) },
            { label: 'Reintegros', value: formatMoney(report.totals.refunds) },
            {
              label: 'Compras',
              value: formatCount(report.totals.purchases),
              note: plural(report.totals.tickets, 'boleto'),
            },
          ]}
        />
      ) : null}
      <Sheet>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
          <h2 className="h2">Ventas por {SALES_GROUP_BY_LABELS[groupBy].toLowerCase()}</h2>
          <Segmented
            label="Agrupar por"
            value={groupBy}
            onChange={(v) => filters.setParams({ agrupar: v === 'day' ? null : v })}
            options={SALES_GROUP_BY.map((g) => ({ value: g, label: SALES_GROUP_BY_LABELS[g] }))}
          />
        </div>
        {query.isPending ? (
          <TableSkeleton columns={8} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : report!.totals.purchases === 0 ? (
          <EmptyState title="Sin ventas en el período">
            No hay compras pagadas entre esas fechas.
          </EmptyState>
        ) : (
          <>
            <div className="border-b border-rule px-5 py-4">
              <ChannelBars
                data={report!.rows.map((r) => ({
                  label: label(r),
                  online: moneyValue(r.online),
                  boxOffice: moneyValue(r.boxOffice),
                }))}
                format={formatMoney}
                formatAxis={formatMoneyAxis}
                ariaLabel={`Ventas por ${SALES_GROUP_BY_LABELS[groupBy].toLowerCase()} del ${formatDate(report!.from)} al ${formatDate(report!.to)}, online y en ventanilla. Los valores están en la tabla de abajo.`}
              />
            </div>
            <DataTable
              caption={`Ventas por ${SALES_GROUP_BY_LABELS[groupBy].toLowerCase()}`}
              columns={columnsFor(groupBy)}
              data={report!.rows}
              getRowId={(r) => r.key}
              renderCard={(r) => (
                <DataCard
                  title={groupBy === 'day' ? formatDayShort(r.key) : r.label}
                  subtitle={`${plural(r.purchases, 'compra')}, ${plural(r.tickets, 'boleto')}`}
                  meta={formatMoney(r.net)}
                />
              )}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}
