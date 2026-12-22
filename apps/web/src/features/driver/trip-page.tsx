'use client';

import {
  type ControlKind,
  type StopAction,
  type TimelineStop,
  type TripPassenger,
  type TripPassengers,
  type TripTimeline,
} from '@boleteria/shared';
import { Flag, MapPin, Play, ScanLine, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { ErrorState } from '@/components/ui/states';
import { TripStatusTag } from '@/features/trips/trip-tags';
import { timelineKey, useLiveTrip, useTimeline } from '@/features/trip-control/trip-control-api';
import { DelayTag, StopTimes } from '@/features/trip-control/timeline-list';
import { ApiRequestError } from '@/lib/api-client';
import { formatTime, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { passengersKey, useTrip, useTripPassengers } from './driver-api';
import { DriverHeader } from './driver-header';
import { useDriverControl } from './offline-provider';
import { passengerName } from './passenger-filter';

function Count({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-lg bg-paper-2 px-2 py-3">
      <b className="font-display text-[30px] leading-none tabular">{value}</b>
      <span className="text-[13px] text-ink-2">{label}</span>
    </div>
  );
}

/**
 * `/driver/viajes/[id]`, Control del viaje (docs/DESIGN.md §6.3): start the trip at the first
 * stop, then one 60 px action that alternates "Salir de X" and "Llegué a Y", and "Finalizar
 * viaje" at the end. Below, the route with scheduled, actual and estimated times.
 */
export function DriverTripPage({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId);
  const passengers = useTripPassengers(tripId);
  const timeline = useTimeline(tripId);
  useLiveTrip(tripId);
  const title = trip.data
    ? `${trip.data.lineCode} de las ${formatTime(trip.data.departureAt)}`
    : 'Viaje';
  const sub =
    trip.data?.origin && trip.data.destination
      ? `${trip.data.origin} → ${trip.data.destination}`
      : trip.data?.routeName;
  const failed = trip.error ?? passengers.error ?? timeline.error;

  return (
    <>
      <DriverHeader
        title={title}
        sub={sub}
        back="/driver"
        refresh={[['trips', tripId], passengersKey(tripId), timelineKey(tripId)]}
      />
      <main id="contenido" tabIndex={-1} className="flex flex-col gap-4 px-4 py-5">
        {failed ? (
          <Sheet>
            <ErrorState
              error={failed}
              onRetry={() => {
                void trip.refetch();
                void passengers.refetch();
                void timeline.refetch();
              }}
            />
          </Sheet>
        ) : !passengers.data || !timeline.data ? (
          <div aria-busy="true" aria-label="Cargando el viaje" className="flex flex-col gap-3">
            <div className="skeleton h-44 rounded-xl" />
            <div className="skeleton h-[60px] rounded-md" />
            <div className="skeleton h-64 rounded-xl" />
          </div>
        ) : (
          <TripBody tripId={tripId} data={passengers.data} timeline={timeline.data} />
        )}
      </main>
    </>
  );
}

/** Stop shown on the card: where the bus is, the next one, or the first before starting. */
function focusStop(timeline: TripTimeline): { stop: TimelineStop | undefined; label: string } {
  const stops = timeline.stops;
  const at = (order: number | null) => stops.find((s) => s.stopOrder === order);
  if (timeline.status === 'SCHEDULED') return { stop: stops[0], label: 'Primera parada' };
  if (timeline.status !== 'IN_PROGRESS') return { stop: stops.at(-1), label: 'Última parada' };
  if (timeline.atStop) return { stop: at(timeline.currentStopOrder), label: 'Estás en' };
  const next = timeline.next;
  if (next.kind === 'arrive') return { stop: at(next.stopOrder), label: 'Próxima' };
  return { stop: at(timeline.currentStopOrder), label: 'Estás en' };
}

const pendingAt = (passengers: TripPassenger[], stopOrder: number | undefined) =>
  passengers.filter((p) => p.fromOrder === stopOrder && p.boardingStatus === 'PENDING');

function TripBody({
  tripId,
  data,
  timeline,
}: {
  tripId: string;
  data: TripPassengers;
  timeline: TripTimeline;
}) {
  const control = useDriverControl(tripId);
  const [confirm, setConfirm] = useState<StopAction['kind'] | null>(null);
  const { stop, label } = focusStop(timeline);
  if (!stop) return null;
  const counts = data.stops.find((s) => s.stopOrder === stop.stopOrder);
  const next = timeline.next;
  const nameOf = (order: number) => timeline.stops.find((s) => s.stopOrder === order)?.name ?? '';
  const routeStopOf = (order: number) =>
    timeline.stops.find((s) => s.stopOrder === order)?.routeStopId ?? '';

  // Leaving a stop turns who did not get on there into "No se presentó".
  const leaving =
    next.kind === 'start'
      ? timeline.stops[0]?.stopOrder
      : next.kind === 'depart'
        ? next.stopOrder
        : undefined;
  const pending = pendingAt(data.passengers, leaving);
  const pendingTotal = data.counts.pending;
  const live = timeline.status === 'IN_PROGRESS';

  const run = (action: ControlKind, done: string) =>
    control.mutate(action, {
      onSuccess: (result) => {
        setConfirm(null);
        const noShow =
          result.noShow === 1
            ? '1 pasajero quedó como "No se presentó".'
            : result.noShow > 1
              ? `${result.noShow} pasajeros quedaron como "No se presentó".`
              : '';
        const queued = result.queued ? 'Sin conexión: se envía cuando vuelva la señal.' : '';
        toast(done, { description: [noShow, queued].filter(Boolean).join(' ') || undefined });
      },
    });

  const act = () => {
    if (next.kind === 'start') {
      return run({ kind: 'start' }, `Saliste de ${nameOf(timeline.stops[0]!.stopOrder)}`);
    }
    if (next.kind === 'depart') {
      return run(
        { kind: 'depart', routeStopId: routeStopOf(next.stopOrder) },
        `Saliste de ${nameOf(next.stopOrder)}`,
      );
    }
    if (next.kind === 'arrive') {
      return run(
        { kind: 'arrive', routeStopId: routeStopOf(next.stopOrder) },
        `Llegaste a ${nameOf(next.stopOrder)}`,
      );
    }
    if (next.kind === 'finish') return run({ kind: 'finish' }, 'Viaje finalizado');
  };
  const onAction = () => {
    if ((next.kind === 'start' || next.kind === 'depart') && pending.length > 0) {
      setConfirm(next.kind);
    } else if (next.kind === 'finish' && pendingTotal > 0) {
      setConfirm('finish');
    } else {
      act();
    }
  };

  const actionLabel =
    next.kind === 'start'
      ? 'Iniciar viaje'
      : next.kind === 'depart'
        ? `Salir de ${nameOf(next.stopOrder)}`
        : next.kind === 'arrive'
          ? `Llegué a ${nameOf(next.stopOrder)}`
          : 'Finalizar viaje';
  const ActionIcon = next.kind === 'finish' ? Flag : next.kind === 'arrive' ? MapPin : Play;
  const error =
    control.error instanceof ApiRequestError
      ? control.error.message
      : control.error
        ? 'No pudimos guardar el cambio. Probá de nuevo.'
        : null;

  const time =
    timeline.status === 'SCHEDULED'
      ? `salida ${formatTime(stop.scheduledDeparture)}`
      : stop.actualArrival
        ? `llegó ${formatTime(stop.actualArrival)}`
        : `llegada estimada ${formatTime(stop.estimatedArrival)}`;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border border-rule bg-paper p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[14px] text-ink-3">{label}</span>
          <span className="flex flex-wrap gap-2">
            {live ? <DelayTag minutes={timeline.delayMinutes} /> : null}
            <TripStatusTag status={timeline.status} />
          </span>
        </div>
        <div>
          <p className="font-display text-[30px] leading-none font-bold uppercase">{stop.name}</p>
          <p className="mt-1 text-ink-2">
            {stop.city}, {time}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Count value={counts?.boarding ?? 0} label="suben" />
          <Count value={counts?.alighting ?? 0} label="bajan" />
          <Count value={data.counts.boarded} label="a bordo" />
        </div>
      </section>

      {data.closedReason ? (
        <Notice tone="warn" title="Embarque cerrado">
          {data.closedReason}
        </Notice>
      ) : pending.length > 0 ? (
        <Notice tone="warn" title={`Faltan ${plural(pending.length, 'pasajero')} por subir acá`}>
          Escaneá sus boletos o buscalos en Pasajeros antes de salir.
        </Notice>
      ) : timeline.status === 'SCHEDULED' ? (
        <Notice tone="info" title="Escaneá los boletos antes de salir">
          Si alguien no tiene el QR, buscalo en Pasajeros por nombre o DNI.
        </Notice>
      ) : null}

      {error ? (
        <Notice tone="bad" title="No se pudo guardar">
          {error}
        </Notice>
      ) : null}

      {next.kind !== 'none' ? (
        <Button
          size="xxl"
          variant={next.kind === 'finish' ? 'signal' : 'act'}
          loading={control.isPending && confirm === null}
          disabled={control.isPending}
          onClick={onAction}
        >
          <ActionIcon aria-hidden />
          {actionLabel}
        </Button>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <Button asChild variant="line" size="lg">
          <Link href={`/driver/viajes/${tripId}/escanear`}>
            <ScanLine aria-hidden />
            Escanear
          </Link>
        </Button>
        <Button asChild variant="line" size="lg">
          <Link href={`/driver/viajes/${tripId}/pasajeros`}>
            <Users aria-hidden />
            Pasajeros
          </Link>
        </Button>
        <Button asChild variant="line" size="lg" className="col-span-2">
          <Link href={`/driver/viajes/${tripId}/incidencia`}>
            <TriangleAlert aria-hidden />
            Reportar incidencia
          </Link>
        </Button>
      </div>

      <Sheet>
        <h2 className="h2 border-b border-rule px-4 py-3">Recorrido</h2>
        <ol>
          {timeline.stops.map((s) => {
            const c = data.stops.find((x) => x.stopOrder === s.stopOrder);
            const here = s.stopOrder === stop.stopOrder;
            const passed = Boolean(s.actualArrival) || s.skipped;
            return (
              <li
                key={s.stopOrder}
                aria-current={here ? 'location' : undefined}
                className="flex min-h-[60px] items-center gap-3 border-t border-rule px-4 py-2 first:border-t-0"
              >
                <span
                  aria-hidden
                  className={cn(
                    'size-3 shrink-0 rounded-full border-2 border-act',
                    passed && 'bg-act',
                    here && 'size-4 border-signal bg-signal',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <b className="block truncate">{s.name}</b>
                  <span className="text-[13px] text-ink-3">
                    {c?.boarding ?? 0} suben, {c?.alighting ?? 0} bajan
                  </span>
                </span>
                <StopTimes stop={s} status={timeline.status} />
              </li>
            );
          })}
        </ol>
      </Sheet>

      <ConfirmDialog
        open={confirm === 'start' || confirm === 'depart'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Salir con ${plural(pending.length, 'pendiente')}`}
        confirmLabel={confirm === 'start' ? 'Iniciar igual' : 'Salir igual'}
        busyLabel="Guardando"
        busy={control.isPending}
        variant="act"
        onConfirm={act}
        error={
          error ? (
            <Notice tone="bad" title="No se pudo guardar">
              {error}
            </Notice>
          ) : undefined
        }
      >
        <p>
          Estos pasajeros quedan como &quot;No se presentó&quot;. Si aparecen después, podés
          subirlos igual desde Pasajeros:
        </p>
        <ul className="mt-3 flex flex-col gap-1">
          {pending.map((p) => (
            <li key={p.code}>
              <b className="tabular">Asiento {p.seatNumber}</b>, {passengerName(p)}
            </li>
          ))}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirm === 'finish'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title="Finalizar el viaje"
        confirmLabel="Finalizar viaje"
        busyLabel="Finalizando"
        busy={control.isPending}
        variant="act"
        onConfirm={act}
      >
        {pendingTotal === 1
          ? 'El pasajero que no subió queda'
          : `Los ${pendingTotal} pasajeros que no subieron quedan`}{' '}
        como &quot;No se presentó&quot;. Después ya no se puede embarcar a nadie en este viaje.
      </ConfirmDialog>
    </>
  );
}
