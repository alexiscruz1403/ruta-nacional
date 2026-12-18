'use client';

import { type TripPassengers } from '@boleteria/shared';
import { ScanLine, Users } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { Sheet } from '@/components/ui/sheet';
import { ErrorState } from '@/components/ui/states';
import { TripStatusTag } from '@/features/trips/trip-tags';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useTrip, useTripPassengers } from './driver-api';
import { DriverHeader } from './driver-header';
import { useCurrentStop } from './use-current-stop';

function Count({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col items-center rounded-lg bg-paper-2 px-2 py-3">
      <b className="font-display text-[30px] leading-none tabular">{value}</b>
      <span className="text-[13px] text-ink-2">{label}</span>
    </div>
  );
}

/**
 * `/driver/viajes/[id]`: the stop where the driver is, its counts and the route with who gets
 * on and off at each stop. Starting and finishing the trip come with stage 7.
 */
export function DriverTripPage({ tripId }: { tripId: string }) {
  const trip = useTrip(tripId);
  const passengers = useTripPassengers(tripId);
  const title = trip.data
    ? `${trip.data.lineCode} de las ${formatTime(trip.data.departureAt)}`
    : 'Viaje';
  const sub =
    trip.data?.origin && trip.data.destination
      ? `${trip.data.origin} → ${trip.data.destination}`
      : trip.data?.routeName;

  return (
    <>
      <DriverHeader title={title} sub={sub} back="/driver" />
      <main id="contenido" className="flex flex-col gap-4 px-4 py-5">
        {trip.isPending || passengers.isPending ? (
          <div aria-busy="true" aria-label="Cargando el viaje" className="flex flex-col gap-3">
            <div className="skeleton h-44 rounded-xl" />
            <div className="skeleton h-[60px] rounded-md" />
            <div className="skeleton h-64 rounded-xl" />
          </div>
        ) : trip.isError || passengers.isError ? (
          <Sheet>
            <ErrorState
              error={trip.error ?? passengers.error}
              onRetry={() => {
                void trip.refetch();
                void passengers.refetch();
              }}
            />
          </Sheet>
        ) : (
          <TripBody tripId={tripId} data={passengers.data} status={trip.data.status} />
        )}
      </main>
    </>
  );
}

function TripBody({
  tripId,
  data,
  status,
}: {
  tripId: string;
  data: TripPassengers;
  status: TripPassengers['status'];
}) {
  const [current] = useCurrentStop(
    tripId,
    data.stops.map((s) => s.stopOrder),
  );
  const stop = data.stops.find((s) => s.stopOrder === current) ?? data.stops[0];
  if (!stop) return null;
  const first = stop.stopOrder === data.stops[0]?.stopOrder;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border border-rule bg-paper p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] text-ink-3">{first ? 'Primera parada' : 'Estás en'}</span>
          <TripStatusTag status={status} />
        </div>
        <div>
          <p className="font-display text-[30px] leading-none font-bold uppercase">{stop.name}</p>
          <p className="mt-1 text-ink-2">
            {stop.city}, {first ? 'salida' : 'llegada'}{' '}
            {formatTime(first ? stop.departureAt : stop.arrivalAt)}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Count value={stop.boarding} label="suben acá" />
          <Count value={data.counts.sold} label="vendidos" />
          <Count value={data.counts.boarded} label="a bordo" />
        </div>
      </section>

      {data.closedReason ? (
        <Notice tone="warn" title="Embarque cerrado">
          {data.closedReason}
        </Notice>
      ) : (
        <Notice tone="info" title="Escaneá los boletos antes de salir">
          Si alguien no tiene el QR, buscalo en Pasajeros por nombre o DNI.
        </Notice>
      )}

      <Button asChild size="xxl">
        <Link href={`/driver/viajes/${tripId}/escanear`}>
          <ScanLine aria-hidden />
          Escanear boleto
        </Link>
      </Button>
      <Button asChild variant="line" size="lg" className="w-full">
        <Link href={`/driver/viajes/${tripId}/pasajeros`}>
          <Users aria-hidden />
          Ver pasajeros
        </Link>
      </Button>

      <Sheet>
        <h2 className="h2 border-b border-rule px-4 py-3">Recorrido</h2>
        <ol>
          {data.stops.map((s) => (
            <li
              key={s.stopOrder}
              aria-current={s.stopOrder === stop.stopOrder ? 'location' : undefined}
              className="flex min-h-[60px] items-center gap-3 border-t border-rule px-4 py-2 first:border-t-0"
            >
              <span
                aria-hidden
                className={cn(
                  'size-3 shrink-0 rounded-full border-2 border-act',
                  s.stopOrder === stop.stopOrder && 'size-4 border-signal bg-signal',
                )}
              />
              <span className="min-w-0 flex-1">
                <b className="block truncate">{s.name}</b>
                <span className="text-[13px] text-ink-3">
                  {s.boarding} suben, {s.alighting} bajan
                </span>
              </span>
              <span className="font-display text-[18px] font-bold tabular">
                {formatTime(s.arrivalAt)}
              </span>
            </li>
          ))}
        </ol>
      </Sheet>
    </>
  );
}
