'use client';

import { BarChart3, Clock, Receipt } from 'lucide-react';
import { Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { TabFade } from '@/components/ui/tab-fade';
import { useLineOptions } from '@/features/schedules/options';
import { toQuery } from '@/lib/api-client';
import { ExportButton } from './export-button';
import { OccupancyTab } from './occupancy-tab';
import { PunctualityTab } from './punctuality-tab';
import { type ReportTab, useReportFilters } from './report-filters';
import { SalesTab, salesGroupBy } from './sales-tab';

const TABS: { value: ReportTab; label: string; icon: typeof BarChart3 }[] = [
  { value: 'ocupacion', label: 'Ocupación', icon: BarChart3 },
  { value: 'ventas', label: 'Ventas', icon: Receipt },
  { value: 'puntualidad', label: 'Puntualidad', icon: Clock },
];

/** `/admin/reportes?tab=` (docs/DESIGN.md §6.2): occupancy, sales and punctuality. */
export function ReportsPage() {
  const filters = useReportFilters();
  const lines = useLineOptions();
  const { tab, from, to, lineId } = filters;

  const exportPath =
    tab === 'ocupacion'
      ? `/reports/occupancy/trips/export.csv${toQuery({ from, to, lineId })}`
      : tab === 'ventas'
        ? `/reports/sales/export.csv${toQuery({ from, to, lineId, groupBy: salesGroupBy(filters.search) })}`
        : `/reports/punctuality/export.csv${toQuery({ from, to, lineId })}`;

  return (
    <>
      <PageHeader
        refresh={[['reports']]}
        title="Reportes"
        description="Ocupación, ventas y puntualidad de la operación en el período que elijas."
        actions={filters.rangeError ? null : <ExportButton path={exportPath} />}
      />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Segmented
          label="Reporte"
          value={tab}
          onChange={(v) => filters.setParams({ tab: v === 'ocupacion' ? null : v })}
          options={TABS.map((t) => ({
            value: t.value,
            label: (
              <>
                <t.icon aria-hidden className="size-4" />
                {t.label}
              </>
            ),
          }))}
        />
        <span className="inline-flex items-center gap-2">
          <Input
            type="date"
            aria-label="Desde"
            value={from}
            onChange={(e) => filters.setParams({ from: e.target.value })}
            className="w-auto"
          />
          <span className="text-ink-3">a</span>
          <Input
            type="date"
            aria-label="Hasta"
            value={to}
            onChange={(e) => filters.setParams({ to: e.target.value })}
            className="w-auto"
          />
        </span>
        <Select
          aria-label="Línea"
          value={lineId}
          onChange={(e) => filters.setParams({ linea: e.target.value })}
          className="w-auto"
        >
          <option value="">Todas las líneas</option>
          {lines.data?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.code} {l.name}
            </option>
          ))}
        </Select>
      </div>

      {filters.rangeError ? (
        <Notice tone="warn" title="Revisá las fechas">
          {filters.rangeError}
        </Notice>
      ) : (
        <TabFade value={tab}>
          {tab === 'ocupacion' ? (
            <OccupancyTab filters={filters} />
          ) : tab === 'ventas' ? (
            <SalesTab filters={filters} />
          ) : (
            <PunctualityTab filters={filters} />
          )}
        </TabFade>
      )}
    </>
  );
}
