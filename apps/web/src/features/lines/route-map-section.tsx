'use client';

import { type RouteDetail } from '@boleteria/shared';
import { useMemo } from 'react';
import { RouteMap } from '@/components/map';
import { routePoints } from '@/components/map/map-points';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { plural } from '@/lib/format';

/** The saved route on a map, with a text summary for those who do not see it. */
export function RouteMapSection({ route }: { route: RouteDetail }) {
  const { points, missing } = useMemo(() => routePoints(route.stops), [route.stops]);
  if (route.stops.length === 0) return null;

  const first = route.stops[0]!;
  const last = route.stops.at(-1)!;
  return (
    <Sheet>
      <h2 id={`map-${route.id}`} className="h2 border-b border-rule px-5 py-4">
        Mapa del recorrido
      </h2>
      <div className="flex flex-col gap-3 p-5">
        <p className="text-ink-2">
          {plural(route.stops.length, 'parada')}, de {first.stopName} a {last.stopName}, en el orden
          de la lista de abajo.
        </p>
        {missing.length ? (
          <Notice tone="warn" title={`${plural(missing.length, 'parada')} sin coordenadas`}>
            {missing.join(', ')} no {missing.length === 1 ? 'aparece' : 'aparecen'} en el mapa.
            Cargalas desde Paradas.
          </Notice>
        ) : null}
        {points.length ? (
          <div role="img" aria-labelledby={`map-${route.id}`} data-testid="route-map">
            <RouteMap points={points} />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
