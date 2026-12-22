'use client';

import { type Paginated, type Schedule, describeDays } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { CalendarPlus, Plus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ActiveTag } from '@/components/admin/active-tag';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { api, toQuery } from '@/lib/api-client';
import { formatDate } from '@/lib/format';
import { usePanel } from '@/lib/use-panel';
import { UnassignedTag } from '../trips/trip-tags';
import { describeTimes, lastDepartureLabel, useLineOptions } from './options';
import { ScheduleForm } from './schedule-form';

/** `07:30` or `06:00 a 22:00` (`⁺¹` past midnight) with `cada 30 min` below. */
function Departures({ s }: { s: Schedule }) {
  if (!s.lastDeparture) {
    return <p className="font-display text-[22px] font-bold tabular">{s.firstDeparture}</p>;
  }
  return (
    <div>
      <p className="font-display text-[22px] font-bold tabular">
        {s.firstDeparture} <span className="text-[15px] font-semibold text-ink-3">a</span>{' '}
        {lastDepartureLabel(s)}
      </p>
      <p className="text-[13px] text-ink-3">cada {s.frequencyMinutes} min</p>
    </div>
  );
}

const route = (s: Schedule) =>
  s.origin && s.destination ? `${s.origin} a ${s.destination}` : s.routeName;

const col = columnHelper<Schedule>();
const columns: TableColumn<Schedule>[] = col.columns([
  col.accessor('firstDeparture', {
    header: 'Salidas',
    cell: (c) => <Departures s={c.row.original} />,
  }),
  col.accessor('lineCode', {
    header: 'Línea',
    cell: (c) => (
      <div>
        <p className="font-display text-[18px] font-bold tracking-wide">{c.getValue()}</p>
        <p className="text-[13px] text-ink-3">{route(c.row.original)}</p>
      </div>
    ),
  }),
  col.accessor('daysOfWeek', {
    header: 'Días',
    cell: (c) => (
      <div>
        <p>{describeDays(c.getValue())}</p>
        <p className="text-[13px] text-ink-3 tabular">
          {formatDate(c.row.original.validFrom)} al {formatDate(c.row.original.validTo)}
        </p>
      </div>
    ),
  }),
  col.display({
    id: 'defaults',
    header: 'Por defecto',
    cell: (c) => {
      const s = c.row.original;
      if (!s.defaultVehicleLabel && !s.defaultDriverName) return <UnassignedTag />;
      return (
        <div>
          <p>{s.defaultVehicleLabel ?? 'Sin vehículo'}</p>
          <p className="text-[13px] text-ink-3">{s.defaultDriverName ?? 'Sin conductor'}</p>
        </div>
      );
    },
  }),
  col.accessor('generatedUntil', {
    header: 'Viajes hasta',
    cell: (c) => {
      const v = c.getValue();
      return v ? (
        <span className="tabular">{formatDate(v)}</span>
      ) : (
        <span className="text-ink-3">Sin generar</span>
      );
    },
  }),
  col.accessor('active', { header: 'Estado', cell: (c) => <ActiveTag active={c.getValue()} /> }),
]);

const LIMIT = 20;

/** Page `/admin/horarios` (docs/DESIGN.md §6.2, Horarios). */
export function SchedulesPage() {
  const [lineId, setLineId] = useState('');
  const [active, setActive] = useState('true');
  const [page, setPage] = useState(1);
  const panel = usePanel<Schedule>();
  const lines = useLineOptions();

  const params = useMemo(() => ({ lineId, active, page, limit: LIMIT }), [lineId, active, page]);
  const query = useQuery({
    queryKey: ['schedules', params],
    queryFn: () => api<Paginated<Schedule>>(`/schedules${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });
  const filtered = Boolean(lineId) || active !== 'true';

  return (
    <>
      <PageHeader
        refresh={[['schedules']]}
        title="Horarios"
        description="Salidas fijas o por frecuencia de cada recorrido. De acá salen los viajes."
        actions={
          <>
            <Button variant="line" asChild>
              <Link href="/admin/horarios/generar">
                <CalendarPlus aria-hidden />
                Generar viajes
              </Link>
            </Button>
            <Button onClick={() => panel.show(null)}>
              <Plus aria-hidden />
              Nuevo horario
            </Button>
          </>
        }
      />
      <Sheet>
        <div className="flex flex-wrap items-center gap-3 border-b border-rule p-4">
          <Select
            aria-label="Línea"
            value={lineId}
            onChange={(e) => {
              setLineId(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="">Todas las líneas</option>
            {lines.data?.map((l) => (
              <option key={l.id} value={l.id}>
                {l.code} {l.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Estado"
            value={active}
            onChange={(e) => {
              setActive(e.target.value);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="true">Activos</option>
            <option value="false">Inactivos</option>
            <option value="">Todos</option>
          </Select>
        </div>
        {query.isPending ? (
          <TableSkeleton columns={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : query.data.data.length === 0 ? (
          <EmptyState
            title={filtered ? 'Sin resultados' : 'Todavía no hay horarios'}
            action={
              filtered ? undefined : (
                <Button variant="line" onClick={() => panel.show(null)}>
                  Cargar el primer horario
                </Button>
              )
            }
          >
            {filtered
              ? 'No encontramos horarios con esos filtros.'
              : 'Cargá las salidas de cada recorrido y después generá los viajes.'}
          </EmptyState>
        ) : (
          <>
            <DataTable<Schedule>
              caption="Horarios"
              columns={columns}
              data={query.data.data}
              getRowId={(s) => s.id}
              onRowClick={(s) => panel.show(s)}
              renderCard={(s) => (
                <DataCard
                  title={`${s.lineCode} ${describeTimes(s)}`}
                  subtitle={`${route(s)} · ${describeDays(s.daysOfWeek)}`}
                  status={<ActiveTag active={s.active} />}
                  meta={s.frequencyMinutes ? `cada ${s.frequencyMinutes} min` : undefined}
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
      <ScheduleForm
        key={panel.formKey}
        open={panel.open}
        onOpenChange={panel.setOpen}
        schedule={panel.editing}
      />
    </>
  );
}
