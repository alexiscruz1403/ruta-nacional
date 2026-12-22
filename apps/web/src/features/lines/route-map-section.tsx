'use client';

import {
  type LatLngTuple,
  type RouteDetail,
  type RouteLeg,
  type RoutePathSource,
  type TracedRoutePath,
  legKey,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Route as RouteIcon, Spline } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { RouteMap, RoutePathMap } from '@/components/map';
import { type PathLeg, pathLegs, routePath, routePoints } from '@/components/map/map-points';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { ApiRequestError, api } from '@/lib/api-client';
import { plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { saved as wasSaved, useUnsavedChanges } from '@/features/unsaved/unsaved-changes';

/** The saved route on a map, with a text summary for those who do not see it. */
export function RouteMapSection({ route }: { route: RouteDetail }) {
  const { points, missing } = useMemo(() => routePoints(route.stops), [route.stops]);
  const path = useMemo(() => routePath(route.stops, route.legs), [route.stops, route.legs]);
  const [editing, setEditing] = useState(false);
  if (route.stops.length === 0) return null;

  const first = route.stops[0]!;
  const last = route.stops.at(-1)!;
  const legCount = route.stops.length - 1;
  return (
    <Sheet>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
        <h2 id={`map-${route.id}`} className="h2">
          {editing ? 'Trazado del recorrido' : 'Mapa del recorrido'}
        </h2>
        {!editing && points.length >= 2 ? (
          <Button variant="line" size="sm" onClick={() => setEditing(true)}>
            <Spline aria-hidden />
            Editar trazado
          </Button>
        ) : null}
      </div>
      {editing ? (
        <RoutePathEditor route={route} onDone={() => setEditing(false)} />
      ) : (
        <div className="flex flex-col gap-3 p-5">
          <p className="text-ink-2">
            {plural(route.stops.length, 'parada')}, de {first.stopName} a {last.stopName}, en el
            orden de la lista de abajo.{' '}
            {legCount > 0
              ? route.legs.length === 0
                ? 'Las paradas se unen en línea recta.'
                : `${route.legs.length} de ${plural(legCount, 'tramo')} siguen el camino real.`
              : null}
          </p>
          {missing.length ? (
            <Notice tone="warn" title={`${plural(missing.length, 'parada')} sin coordenadas`}>
              {missing.join(', ')} no {missing.length === 1 ? 'aparece' : 'aparecen'} en el mapa.
              Cargalas desde Paradas.
            </Notice>
          ) : null}
          {points.length ? (
            <div role="img" aria-labelledby={`map-${route.id}`} data-testid="route-map">
              <RouteMap points={points} path={path} />
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}

function legState(leg: PathLeg): string {
  if (!leg.from || !leg.to) return 'sin coordenadas';
  if (leg.source === null) return 'en línea recta';
  const n = plural(leg.points.length, 'punto');
  return leg.source === 'AUTO' ? `por rutas, ${n}` : `ajustado a mano, ${n}`;
}

const errorText = (e: unknown) =>
  e instanceof ApiRequestError ? e.message : 'Ocurrió un error inesperado.';

/**
 * Draws the real path: "Trazar por rutas" asks the API for the road (OSRM) and the map adjusts
 * it by hand. Nothing is saved until "Guardar trazado".
 */
function RoutePathEditor({ route, onDone }: { route: RouteDetail; onDone(): void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => new Map(route.legs.map((l) => [legKey(l), l])));
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const { points } = useMemo(() => routePoints(route.stops), [route.stops]);
  const legs = useMemo(() => pathLegs(route.stops, [...draft.values()]), [route.stops, draft]);
  const chosen = legs.find((l) => l.key === selected) ?? null;

  const setLeg = (leg: PathLeg, legPoints: LatLngTuple[], source: RoutePathSource) =>
    setDraft((current) => {
      const next = new Map(current);
      if (legPoints.length === 0) next.delete(leg.key);
      else
        next.set(leg.key, {
          fromStopId: leg.fromStopId,
          toStopId: leg.toStopId,
          points: legPoints,
          source,
        });
      return next;
    });

  const trace = useMutation({
    mutationFn: (leg: PathLeg | null) =>
      api<TracedRoutePath>(`/routes/${route.id}/path/trace`, {
        method: 'POST',
        json: leg ? { fromStopId: leg.fromStopId, toStopId: leg.toStopId } : {},
      }),
    onSuccess: (traced) => {
      setDraft((current) => {
        const next = new Map(current);
        for (const leg of traced.legs) next.set(legKey(leg), leg);
        return next;
      });
      setSkipped(traced.skipped);
      setError(null);
      toast(
        traced.legs.length === 1
          ? 'Tramo trazado por rutas'
          : `${plural(traced.legs.length, 'tramo')} trazados por rutas`,
      );
    },
    onError: (e) => setError(errorText(e)),
  });

  const save = useMutation({
    mutationFn: () =>
      api<RouteDetail>(`/routes/${route.id}/path`, {
        method: 'PUT',
        json: { legs: [...draft.values()] satisfies RouteLeg[] },
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['routes', route.id], saved);
      toast('Trazado guardado');
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });

  // Every edit replaces the map, so another identity means something changed.
  const [initial] = useState(draft);
  useUnsavedChanges({ dirty: draft !== initial, save: () => wasSaved(save.mutateAsync()) });

  const busy = trace.isPending || save.isPending;
  return (
    <div className="flex flex-col gap-4 p-5">
      <p className="text-ink-2">
        Tocá un tramo para elegirlo. En el tramo elegido, tocá la línea para sumar un punto,
        arrastrá los puntos para moverlos y tocá uno para borrarlo. Los puntos no son paradas: solo
        dibujan el camino.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="line"
          onClick={() => trace.mutate(null)}
          needsConnection
          loading={trace.isPending && trace.variables === null}
          disabled={busy}
        >
          <RouteIcon aria-hidden />
          {trace.isPending && trace.variables === null ? 'Trazando…' : 'Trazar todo por rutas'}
        </Button>
        {chosen ? (
          <>
            <span className="text-[14px] text-ink-2">
              Tramo elegido:{' '}
              <strong className="text-ink">
                {chosen.fromName} → {chosen.toName}
              </strong>
            </span>
            <Button variant="quiet" size="sm" onClick={() => setSelected(null)}>
              Soltar tramo
            </Button>
          </>
        ) : null}
      </div>

      <div role="application" aria-label="Mapa para editar el trazado" data-testid="route-path-map">
        <RoutePathMap
          stops={points}
          legs={legs}
          selected={selected}
          onSelect={setSelected}
          onChange={(key, legPoints) => {
            const leg = legs.find((l) => l.key === key);
            if (leg) setLeg(leg, legPoints, 'MANUAL');
          }}
        />
      </div>

      <ol className="flex flex-col divide-y divide-rule rounded-md border border-rule">
        {legs.map((leg, i) => {
          const drawable = Boolean(leg.from && leg.to);
          const isChosen = leg.key === selected;
          return (
            <li
              key={leg.key}
              data-testid="route-leg"
              className={cn(
                'flex flex-wrap items-center gap-2 px-3 py-2',
                isChosen && 'bg-paper-2',
              )}
            >
              <button
                type="button"
                aria-pressed={isChosen}
                disabled={!drawable}
                onClick={() => setSelected(isChosen ? null : leg.key)}
                className="min-h-10 min-w-0 flex-1 rounded-md px-1 text-left disabled:cursor-not-allowed"
              >
                <span className="font-semibold">
                  {i + 1}. {leg.fromName} → {leg.toName}
                </span>
                <span className="block text-[13px] text-ink-3">{legState(leg)}</span>
              </button>
              <Button
                variant="quiet"
                size="sm"
                disabled={!drawable || busy}
                needsConnection
                loading={trace.isPending && trace.variables?.key === leg.key}
                onClick={() => trace.mutate(leg)}
                aria-label={`Trazar por rutas ${leg.fromName} a ${leg.toName}`}
              >
                Trazar
              </Button>
              <Button
                variant="quiet"
                size="sm"
                disabled={leg.source === null || busy}
                onClick={() => setLeg(leg, [], 'MANUAL')}
                aria-label={`Dejar en línea recta ${leg.fromName} a ${leg.toName}`}
              >
                Recta
              </Button>
            </li>
          );
        })}
      </ol>

      {skipped.length ? (
        <Notice tone="warn" title={`${plural(skipped.length, 'tramo')} sin trazar`}>
          {skipped.join(', ')}: falta cargar las coordenadas de alguna parada.
        </Notice>
      ) : null}
      {error ? <Notice tone="bad" title={error} /> : null}

      <div className="flex flex-wrap gap-3">
        <Button
          onClick={() => save.mutate()}
          needsConnection
          loading={save.isPending}
          disabled={busy}
        >
          {save.isPending ? 'Guardando…' : 'Guardar trazado'}
        </Button>
        <Button variant="quiet" onClick={onDone} disabled={save.isPending}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
