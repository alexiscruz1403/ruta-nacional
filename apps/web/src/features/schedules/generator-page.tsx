'use client';

import {
  type GenerateTripsResult,
  MAX_GENERATION_DAYS,
  type Paginated,
  type Schedule,
  addDays,
  dateInBuenosAires,
  daysBetween,
  describeDays,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { plural } from '@/lib/format';
import { describeTimes } from './options';

function rangeError(from: string, to: string): string | null {
  if (!from || !to) return 'Elegí las dos fechas.';
  if (to < from) return 'La fecha hasta tiene que ser posterior.';
  if (daysBetween(from, to) + 1 > MAX_GENERATION_DAYS) {
    return `Generá como máximo ${MAX_GENERATION_DAYS} días por vez.`;
  }
  return null;
}

const viajes = (n: number) => plural(n, 'viaje');

/** Page `/admin/horarios/generar` (docs/DESIGN.md §5.8, Generador de viajes). */
export function GeneratorPage() {
  const queryClient = useQueryClient();
  const today = dateInBuenosAires();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 29));
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [done, setDone] = useState<GenerateTripsResult | null>(null);

  const schedules = useQuery({
    queryKey: ['schedules', { active: 'true', limit: 100 }],
    queryFn: () => api<Paginated<Schedule>>('/schedules?active=true&limit=100'),
    select: (res) => res.data,
  });
  // Every active schedule is picked until the user changes the selection.
  const selected = useMemo(
    () => picked ?? new Set((schedules.data ?? []).map((s) => s.id)),
    [picked, schedules.data],
  );
  const ids = useMemo(() => [...selected].sort(), [selected]);
  const invalid = rangeError(from, to);

  const body = { scheduleIds: ids, from, to };
  const preview = useQuery({
    queryKey: ['schedules', 'generate-preview', body],
    queryFn: () =>
      api<GenerateTripsResult>('/schedules/generate-trips', {
        method: 'POST',
        json: { ...body, dryRun: true },
      }),
    enabled: !invalid && ids.length > 0,
  });

  const generate = useMutation({
    mutationFn: () =>
      api<GenerateTripsResult>('/schedules/generate-trips', { method: 'POST', json: body }),
    onSuccess: async (result) => {
      setDone(result);
      await queryClient.invalidateQueries({ queryKey: ['trips'] });
      await queryClient.invalidateQueries({ queryKey: ['schedules'] });
    },
  });

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
    setDone(null);
  };
  const changeRange = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setDone(null);
  };

  const p = preview.data;

  return (
    <>
      <Link
        href="/admin/horarios"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-ink"
      >
        <ChevronLeft aria-hidden className="size-4" />
        Horarios
      </Link>
      <PageHeader
        title="Generar viajes"
        description="Crea los viajes de los horarios elegidos. Los que ya existen se saltean."
      />

      <div className="flex flex-col gap-5">
        <Sheet className="p-5">
          <div className="grid max-w-xl gap-5 sm:grid-cols-2">
            <Field label="Desde" error={invalid && invalid.includes('dos') ? invalid : undefined}>
              {(f) => (
                <Input
                  {...f}
                  type="date"
                  value={from}
                  onChange={(e) => changeRange(setFrom)(e.target.value)}
                />
              )}
            </Field>
            <Field
              label="Hasta"
              error={invalid && !invalid.includes('dos') ? invalid : undefined}
              hint={
                invalid
                  ? undefined
                  : `${plural(daysBetween(from, to) + 1, 'día')}, máximo ${MAX_GENERATION_DAYS}.`
              }
            >
              {(f) => (
                <Input
                  {...f}
                  type="date"
                  value={to}
                  onChange={(e) => changeRange(setTo)(e.target.value)}
                />
              )}
            </Field>
          </div>
        </Sheet>

        <Sheet>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
            <h2 className="h2">Horarios</h2>
            {schedules.data && schedules.data.length > 0 ? (
              <div className="flex gap-1">
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => setPicked(new Set(schedules.data.map((s) => s.id)))}
                >
                  Todos
                </Button>
                <Button variant="quiet" size="sm" onClick={() => setPicked(new Set())}>
                  Ninguno
                </Button>
              </div>
            ) : null}
          </div>
          {schedules.isPending ? (
            <TableSkeleton columns={2} />
          ) : schedules.isError ? (
            <ErrorState error={schedules.error} onRetry={() => void schedules.refetch()} />
          ) : schedules.data.length === 0 ? (
            <EmptyState
              title="No hay horarios activos"
              action={
                <Button variant="line" asChild>
                  <Link href="/admin/horarios">Ir a Horarios</Link>
                </Button>
              }
            >
              Cargá un horario para poder generar sus viajes.
            </EmptyState>
          ) : (
            <ul>
              {schedules.data.map((s) => (
                <li key={s.id} className="border-t border-rule first:border-t-0">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-5 py-3 hover:bg-act-tint">
                    <input
                      type="checkbox"
                      checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      className="size-4 shrink-0 accent-[var(--act)]"
                    />
                    <span className="w-14 shrink-0 font-display text-[18px] font-bold tracking-wide">
                      {s.lineCode}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold tabular">
                        {s.lastDeparture
                          ? `${describeTimes(s)}, cada ${s.frequencyMinutes} min`
                          : s.firstDeparture}
                      </span>
                      <span className="block truncate text-[13px] text-ink-3">
                        {s.origin} a {s.destination} · {describeDays(s.daysOfWeek)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Sheet>

        {done ? (
          <Notice
            tone="ok"
            title={
              done.created > 0
                ? `${done.created === 1 ? 'Se creó' : 'Se crearon'} ${viajes(done.created)}`
                : 'No había viajes nuevos'
            }
            action={
              <Button variant="line" size="sm" asChild>
                <Link href={`/admin/viajes?from=${from}&to=${to}`}>Ver viajes</Link>
              </Button>
            }
          >
            {done.existing > 0
              ? `${viajes(done.existing)} ${done.existing === 1 ? 'ya existía y se salteó' : 'ya existían y se saltearon'}. `
              : ''}
            {done.unassigned > 0
              ? `${viajes(done.unassigned)} ${done.unassigned === 1 ? 'quedó' : 'quedaron'} sin asignar. `
              : ''}
            Si lo corrés otra vez no se crea nada nuevo.
          </Notice>
        ) : ids.length === 0 ? (
          <Notice tone="warn" title="Elegí al menos un horario">
            Marcá los horarios de los que querés generar viajes.
          </Notice>
        ) : preview.isError ? (
          <Notice tone="bad" title="No pudimos calcular la vista previa">
            {preview.error instanceof ApiRequestError ? preview.error.message : 'Probá de nuevo.'}
          </Notice>
        ) : p && !invalid ? (
          <Notice tone="info" title={`Se van a crear ${viajes(p.created)}`}>
            {p.existing > 0
              ? `${viajes(p.existing)} ${p.existing === 1 ? 'ya existe y se saltea' : 'ya existen y se saltean'}. `
              : ''}
            {p.unassigned > 0
              ? `${viajes(p.unassigned)} ${p.unassigned === 1 ? 'va a quedar' : 'van a quedar'} sin vehículo o conductor: ${p.unassigned === 1 ? 'asignalo' : 'asignalos'} desde Viajes.`
              : ''}
          </Notice>
        ) : null}

        {generate.isError ? (
          <Notice tone="bad" title="No pudimos generar los viajes">
            {generate.error instanceof ApiRequestError ? generate.error.message : 'Probá de nuevo.'}
          </Notice>
        ) : null}

        <div className="flex justify-end">
          <Button
            size="lg"
            needsConnection
            loading={generate.isPending}
            disabled={
              Boolean(invalid) || ids.length === 0 || !p || p.created === 0 || Boolean(done)
            }
            onClick={() => generate.mutate()}
          >
            {generate.isPending
              ? 'Generando…'
              : p && p.created > 0
                ? `Generar ${viajes(p.created)}`
                : 'Generar viajes'}
          </Button>
        </div>
      </div>
    </>
  );
}
