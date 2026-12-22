'use client';

import { type TripTimeline } from '@boleteria/shared';
import { Flag, MapPin, Play } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import {
  IncidentBody,
  IncidentStatusTag,
  ResolveButton,
  incidentFacts,
} from '@/features/trip-control/incident-parts';
import { DelayTag, TimelineTable } from '@/features/trip-control/timeline-list';
import {
  type ControlAction,
  useTimeline,
  useTripControl,
  useTripIncidents,
} from '@/features/trip-control/trip-control-api';
import { ApiRequestError } from '@/lib/api-client';
import { formatTime } from '@/lib/format';

function nextAction(t: TripTimeline): { action: ControlAction; label: string } | null {
  const stop = (order: number) => t.stops.find((s) => s.stopOrder === order);
  const next = t.next;
  if (next.kind === 'start') return { action: { kind: 'start' }, label: 'Iniciar viaje' };
  if (next.kind === 'finish') return { action: { kind: 'finish' }, label: 'Finalizar viaje' };
  if (next.kind === 'arrive' || next.kind === 'depart') {
    const s = stop(next.stopOrder);
    if (!s) return null;
    return {
      action: { kind: next.kind, routeStopId: s.routeStopId },
      label: next.kind === 'arrive' ? `Llegó a ${s.name}` : `Salió de ${s.name}`,
    };
  }
  return null;
}

/**
 * Seguimiento (docs/DESIGN.md §6.2, detalle de viaje): estimated vs. actual by stop, live. The
 * driver moves the trip from the app; operations can record a step for them from here.
 */
export function TripTrackingSection({ tripId }: { tripId: string }) {
  const query = useTimeline(tripId);
  const control = useTripControl(tripId);
  const t = query.data;
  const step = t ? nextAction(t) : null;

  return (
    <Sheet>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="h2">Seguimiento</h2>
          {t?.status === 'IN_PROGRESS' ? <DelayTag minutes={t.delayMinutes} /> : null}
          {t?.actualDepartureAt ? (
            <span className="text-[14px] text-ink-2">
              Salió {formatTime(t.actualDepartureAt)}
              {t.actualArrivalAt ? `, llegó ${formatTime(t.actualArrivalAt)}` : null}
            </span>
          ) : null}
        </div>
        {step ? (
          <Button
            variant={step.action.kind === 'finish' ? 'signal' : 'line'}
            size="sm"
            needsConnection
            loading={control.isPending}
            onClick={() =>
              control.mutate(step.action, {
                onSuccess: (r) =>
                  toast(step.label, {
                    description: r.noShow ? `Sin presentarse: ${r.noShow}.` : undefined,
                  }),
              })
            }
          >
            {step.action.kind === 'finish' ? (
              <Flag aria-hidden />
            ) : step.action.kind === 'start' ? (
              <Play aria-hidden />
            ) : (
              <MapPin aria-hidden />
            )}
            {step.label}
          </Button>
        ) : null}
      </div>
      {control.error ? (
        <div className="px-5 pt-4">
          <Notice tone="bad" title="No se pudo guardar">
            {control.error instanceof ApiRequestError
              ? control.error.message
              : 'Probá de nuevo en unos minutos.'}
          </Notice>
        </div>
      ) : null}
      {query.isPending ? (
        <TableSkeleton rows={4} columns={3} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <TimelineTable timeline={query.data} />
      )}
    </Sheet>
  );
}

/** Incidents of the trip, newest first, with Resolver. */
export function TripIncidentsSection({ tripId }: { tripId: string }) {
  const query = useTripIncidents(tripId);
  return (
    <Sheet>
      <h2 className="h2 border-b border-rule px-5 py-4">Incidencias</h2>
      {query.isPending ? (
        <TableSkeleton rows={2} columns={1} />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyState title="Sin incidencias">
          Si el conductor reporta algo, aparece acá al instante.
        </EmptyState>
      ) : (
        <ul>
          {query.data.map((i) => (
            <li
              key={i.id}
              className="flex flex-col gap-3 border-t border-rule px-5 py-4 first:border-t-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  <b>{incidentFacts(i)}</b>
                  <IncidentStatusTag incident={i} />
                </span>
                <ResolveButton incident={i} />
              </div>
              <IncidentBody incident={i} />
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
