'use client';

import {
  type Paginated,
  TRIP_STATUSES,
  TRIP_STATUS_LABELS,
  type TripSummary,
  addDays,
  dateInBuenosAires,
  weekdayOf,
} from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { LIVE_REFRESH_MS } from '@/lib/live';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  DataCard,
  DataTable,
  Paginator,
  type TableColumn,
  columnHelper,
} from '@/components/ui/data-table';
import { Input, Select } from '@/components/ui/field';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { TabFade } from '@/components/ui/tab-fade';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { api, toQuery } from '@/lib/api-client';
import { arrivalDayNote, formatDayMonth, formatDayShort, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useLineOptions, vehicleLabel } from '../schedules/options';
import { TripForm } from './trip-form';
import { TripStatusTag, UnassignedTag } from './trip-tags';

type View = 'list' | 'cal';

const route = (t: TripSummary) =>
  t.origin && t.destination ? `${t.origin} a ${t.destination}` : t.routeName;

export const isUnassigned = (t: TripSummary) => !t.vehicle || !t.driver;

const col = columnHelper<TripSummary>();
const columns: TableColumn<TripSummary>[] = col.columns([
  col.accessor('departureAt', {
    header: 'Sale',
    cell: (c) => (
      <div>
        <p
          className={cn(
            'font-display text-[24px] leading-none font-bold tabular',
            c.row.original.status === 'CANCELLED' && 'text-ink-3 line-through',
          )}
        >
          {formatTime(c.getValue())}
        </p>
        <p className="mt-1 text-[13px] text-ink-3">{formatDayShort(c.row.original.serviceDate)}</p>
      </div>
    ),
  }),
  col.accessor('arrivalAt', {
    header: 'Llega',
    cell: (c) => {
      const note = arrivalDayNote(c.row.original.departureAt, c.getValue());
      return (
        <span className="block leading-tight">
          <span className="font-display text-[18px] font-semibold text-ink-2 tabular">
            {formatTime(c.getValue())}
          </span>
          {note ? <span className="block text-[12px] text-ink-3">{note}</span> : null}
        </span>
      );
    },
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
  col.display({
    id: 'assignment',
    header: 'Vehículo y conductor',
    cell: (c) => {
      const t = c.row.original;
      if (!t.vehicle && !t.driver) return <UnassignedTag />;
      return (
        <div>
          {t.vehicle ? (
            <p>{vehicleLabel(t.vehicle)}</p>
          ) : (
            <UnassignedTag>Sin vehículo</UnassignedTag>
          )}
          {t.driver ? (
            <p className="text-[13px] text-ink-3">{t.driver.fullName}</p>
          ) : (
            <div className="mt-1">
              <UnassignedTag>Sin conductor</UnassignedTag>
            </div>
          )}
        </div>
      );
    },
  }),
  col.accessor('status', {
    header: 'Estado',
    cell: (c) => <TripStatusTag status={c.getValue()} />,
  }),
]);

const LIMIT = 20;

/** Monday of the week of a day. */
const mondayOf = (day: string) => addDays(day, -weekdayOf(day));

/** Page `/admin/viajes`, list or week (`?v=cal`) (docs/DESIGN.md §6.2). */
export function TripsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const today = dateInBuenosAires();

  const view: View = search.get('v') === 'cal' ? 'cal' : 'list';
  const from = search.get('from') ?? today;
  const to = search.get('to') ?? addDays(today, 6);
  const week = mondayOf(search.get('semana') ?? today);
  const lineId = search.get('linea') ?? '';
  const status = search.get('estado') ?? '';
  const unassigned = search.get('sin-asignar') === '1';
  const page = Number(search.get('pagina') ?? 1) || 1;

  const [panelOpen, setPanelOpen] = useState(false);
  const [panelKey, setPanelKey] = useState(0);
  const lines = useLineOptions();

  /** Filters live in the URL so the back button and shared links keep them. */
  const setParams = (changes: Record<string, string | null>, keepPage = false) => {
    const next = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    if (!keepPage) next.delete('pagina');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  };

  const filters = {
    lineId,
    status,
    unassigned: unassigned ? 'true' : undefined,
  };
  const params =
    view === 'cal'
      ? { ...filters, from: week, to: addDays(week, 6), limit: 1000 }
      : { ...filters, from, to, page, limit: LIMIT };
  const query = useQuery({
    queryKey: ['trips', params],
    queryFn: () => api<Paginated<TripSummary>>(`/trips${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
    refetchInterval: LIVE_REFRESH_MS,
  });
  const filtered = Boolean(lineId || status || unassigned);

  const openTrip = (t: TripSummary) => router.push(`/admin/viajes/${t.id}`);

  return (
    <>
      <PageHeader
        refresh={[['trips']]}
        title="Viajes"
        description="Los viajes generados desde los horarios y los adicionales, con su asignación."
        actions={
          canManage ? (
            <>
              <Button variant="line" asChild>
                <Link href="/admin/horarios/generar">
                  <CalendarPlus aria-hidden />
                  Generar viajes
                </Link>
              </Button>
              <Button
                onClick={() => {
                  setPanelKey((k) => k + 1);
                  setPanelOpen(true);
                }}
              >
                <Plus aria-hidden />
                Viaje adicional
              </Button>
            </>
          ) : null
        }
      />

      <Segmented<View>
        label="Vista"
        value={view}
        options={[
          { value: 'list', label: 'Lista' },
          { value: 'cal', label: 'Semana' },
        ]}
        onChange={(v) => setParams({ v: v === 'cal' ? 'cal' : null })}
        className="mb-4"
      />

      <Sheet>
        <div className="flex flex-wrap items-center gap-3 border-b border-rule p-4">
          {view === 'list' ? (
            <>
              <Input
                type="date"
                aria-label="Desde"
                value={from}
                onChange={(e) => setParams({ from: e.target.value })}
                className="w-auto"
              />
              <span className="text-ink-3">a</span>
              <Input
                type="date"
                aria-label="Hasta"
                value={to}
                onChange={(e) => setParams({ to: e.target.value })}
                className="w-auto"
              />
            </>
          ) : (
            <div className="flex items-center gap-1">
              <Button
                variant="line"
                size="icon"
                aria-label="Semana anterior"
                onClick={() => setParams({ semana: addDays(week, -7) })}
              >
                <ChevronLeft aria-hidden />
              </Button>
              <span className="min-w-[150px] text-center font-semibold tabular">
                {formatDayMonth(week)} al {formatDayMonth(addDays(week, 6))}
              </span>
              <Button
                variant="line"
                size="icon"
                aria-label="Semana siguiente"
                onClick={() => setParams({ semana: addDays(week, 7) })}
              >
                <ChevronRight aria-hidden />
              </Button>
              {week !== mondayOf(today) ? (
                <Button variant="quiet" size="sm" onClick={() => setParams({ semana: null })}>
                  Esta semana
                </Button>
              ) : null}
            </div>
          )}
          <Select
            aria-label="Línea"
            value={lineId}
            onChange={(e) => setParams({ linea: e.target.value })}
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
            value={status}
            onChange={(e) => setParams({ estado: e.target.value })}
            className="w-auto"
          >
            <option value="">Todos los estados</option>
            {TRIP_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TRIP_STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <label className="inline-flex items-center gap-2 text-[14px]">
            <input
              type="checkbox"
              checked={unassigned}
              onChange={(e) => setParams({ 'sin-asignar': e.target.checked ? '1' : null })}
              className="size-4 accent-[var(--act)]"
            />
            Solo sin asignar
          </label>
        </div>

        <TabFade value={view}>
          {query.isPending ? (
            <TableSkeleton columns={5} />
          ) : query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : view === 'cal' ? (
            <WeekGrid week={week} today={today} trips={query.data.data} onOpen={openTrip} />
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title={filtered ? 'Sin resultados' : 'No hay viajes en esas fechas'}
              action={
                canManage && !filtered ? (
                  <Button variant="line" asChild>
                    <Link href="/admin/horarios/generar">Generar viajes</Link>
                  </Button>
                ) : undefined
              }
            >
              {filtered
                ? 'No encontramos viajes con esos filtros.'
                : 'Los viajes salen de los horarios: generalos para las fechas que necesites.'}
            </EmptyState>
          ) : (
            <>
              <DataTable<TripSummary>
                caption="Viajes"
                columns={columns}
                data={query.data.data}
                getRowId={(t) => t.id}
                onRowClick={openTrip}
                renderCard={(t) => (
                  <DataCard
                    title={`${formatTime(t.departureAt)} ${t.lineCode} ${route(t)}`}
                    subtitle={`${formatDayShort(t.serviceDate)} · ${t.vehicle ? vehicleLabel(t.vehicle) : 'Sin vehículo'}`}
                    status={
                      t.status === 'SCHEDULED' && isUnassigned(t) ? (
                        <UnassignedTag />
                      ) : (
                        <TripStatusTag status={t.status} />
                      )
                    }
                  />
                )}
              />
              <Paginator
                page={page}
                limit={LIMIT}
                total={query.data.meta.total}
                onPageChange={(p) => setParams({ pagina: String(p) }, true)}
              />
            </>
          )}
        </TabFade>
      </Sheet>

      {canManage ? <TripForm key={panelKey} open={panelOpen} onOpenChange={setPanelOpen} /> : null}
    </>
  );
}

/** Seven day grid with one chip per trip (docs/DESIGN.md §6.2, Viajes semana). */
function WeekGrid({
  week,
  today,
  trips,
  onOpen,
}: {
  week: string;
  today: string;
  trips: TripSummary[];
  onOpen(t: TripSummary): void;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  return (
    <div className="grid divide-rule max-lg:divide-y lg:grid-cols-7 lg:divide-x">
      {days.map((day) => {
        const ofDay = trips.filter((t) => t.serviceDate === day);
        return (
          <section key={day} aria-label={formatDayShort(day)} className="min-w-0 p-2 lg:min-h-48">
            <h3
              className={cn(
                'mb-2 px-1 text-[13px] font-bold',
                day === today ? 'text-act' : 'text-ink-2',
              )}
            >
              {formatDayShort(day)}
              {day === today ? <span className="sr-only"> (hoy)</span> : null}
            </h3>
            {ofDay.length === 0 ? (
              <p className="px-1 text-[13px] text-ink-3">Sin viajes</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {ofDay.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(t)}
                      aria-label={`${formatTime(t.departureAt)} ${t.lineCode} ${route(t)}, ${TRIP_STATUS_LABELS[t.status]}${isUnassigned(t) ? ', sin asignar' : ''}`}
                      className={cn(
                        'flex w-full min-h-8 items-center gap-1.5 rounded-sm border px-2 text-left text-[13px] transition-colors duration-[var(--dur-1)]',
                        t.status === 'IN_PROGRESS'
                          ? 'border-act bg-act text-on-act'
                          : 'border-rule bg-paper hover:bg-act-tint',
                        t.status === 'CANCELLED' && 'text-ink-3 line-through',
                        t.status === 'SCHEDULED' && isUnassigned(t) && 'border-warn',
                      )}
                    >
                      <span className="font-display font-bold tabular">
                        {formatTime(t.departureAt)}
                      </span>
                      <span className="truncate font-semibold">{t.lineCode}</span>
                      {t.status === 'SCHEDULED' && isUnassigned(t) ? (
                        <span
                          aria-hidden
                          className="ml-auto size-2 shrink-0 rounded-full bg-warn"
                        />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
