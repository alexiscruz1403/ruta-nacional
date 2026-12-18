'use client';

import { type TripOccupancy, type TripSeats, type TripStatus, toPercent } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { SeatMap } from '@/components/seat-map/seat-map';
import { Meter } from '@/components/ui/meter';
import { Sheet } from '@/components/ui/sheet';
import { ErrorState, TableSkeleton } from '@/components/ui/states';
import { api, toQuery } from '@/lib/api-client';
import { cn } from '@/lib/utils';

const NONE: ReadonlySet<number> = new Set();

/**
 * Ocupación (docs/DESIGN.md §6.2, detalle de viaje; RF33): passengers on board in each segment,
 * the average weighted by segment and the peak. While the trip is scheduled, picking a segment
 * shows its seat map read only.
 */
export function TripOccupancySection({ tripId, status }: { tripId: string; status: TripStatus }) {
  const query = useQuery({
    queryKey: ['trips', tripId, 'occupancy'],
    queryFn: () => api<TripOccupancy>(`/trips/${tripId}/occupancy`),
  });
  const [segment, setSegment] = useState(0);
  const o = query.data;
  const current = o?.segments[segment];
  const showMap = status === 'SCHEDULED' && !!o?.capacity && !!current;
  const seats = useQuery({
    queryKey: ['trips', tripId, 'seats', current?.fromOrder, current?.toOrder],
    queryFn: () =>
      api<TripSeats>(
        `/trips/${tripId}/seats${toQuery({ from: current!.fromOrder, to: current!.toOrder })}`,
      ),
    enabled: showMap,
  });

  return (
    <Sheet>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
        <h2 className="h2">Ocupación</h2>
        {o?.capacity ? (
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-ink-2">
            <span className="inline-flex items-center gap-2">
              Promedio <Meter value={o.average} label="Ocupación promedio por tramo" />
            </span>
            <span className="inline-flex items-center gap-2">
              Pico <Meter value={o.peak} label="Ocupación en el tramo más cargado" />
            </span>
          </div>
        ) : null}
      </div>
      {query.isPending ? (
        <TableSkeleton rows={3} columns={2} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : !o!.capacity ? (
        <p className="px-5 py-6 text-ink-2">
          Sin vehículo asignado no hay capacidad para medir la ocupación.
        </p>
      ) : (
        <div className="grid gap-6 px-5 py-4 2xl:grid-cols-[minmax(22rem,1fr)_auto]">
          <ol aria-label="Pasajeros a bordo por tramo" className="flex flex-col gap-1">
            {o!.segments.map((s, i) => {
              const ratio = s.onBoard / o!.capacity!;
              const label = `${s.fromName} a ${s.toName}`;
              const body = (
                <>
                  <span className="flex items-baseline justify-between gap-3 text-[14px]">
                    <span className="truncate font-semibold">
                      {s.fromName} <span className="text-ink-3">a</span> {s.toName}
                    </span>
                    <span className="tabular shrink-0 whitespace-nowrap text-ink-2">
                      {s.onBoard} / {o!.capacity} ({toPercent(ratio)} %)
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="mt-1 block h-2.5 overflow-hidden rounded-sm bg-paper-2"
                  >
                    <span
                      className={cn(
                        'block h-full rounded-sm',
                        ratio >= 1 ? 'bg-series-2' : 'bg-series-1',
                      )}
                      style={{ width: `${Math.min(100, ratio * 100)}%` }}
                    />
                  </span>
                </>
              );
              return (
                <li key={s.fromOrder}>
                  {status === 'SCHEDULED' ? (
                    <button
                      type="button"
                      aria-pressed={i === segment}
                      aria-label={`${label}: ${s.onBoard} de ${o!.capacity} asientos. Ver el plano`}
                      onClick={() => setSegment(i)}
                      className={cn(
                        'block w-full rounded-md px-3 py-2 text-left transition-colors duration-[var(--dur-1)] hover:bg-act-tint focus-visible:bg-act-tint',
                        i === segment && 'bg-act-tint',
                      )}
                    >
                      {body}
                    </button>
                  ) : (
                    <div className="px-3 py-2">{body}</div>
                  )}
                </li>
              );
            })}
          </ol>
          {showMap ? (
            <div className="flex flex-col items-center gap-2">
              <p className="label-caps">
                Plano de {current.fromName} a {current.toName}
              </p>
              {seats.data ? (
                <SeatMap decks={seats.data.decks} seats={seats.data.seats} selected={NONE} />
              ) : seats.isError ? (
                <p className="text-[14px] text-ink-3">No pudimos cargar el plano.</p>
              ) : (
                <div className="skeleton h-40 w-64" />
              )}
            </div>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
