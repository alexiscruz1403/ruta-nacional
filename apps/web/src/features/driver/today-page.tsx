'use client';

import { type DriverTrip, dateInBuenosAires } from '@boleteria/shared';
import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { InstallBanner } from '@/components/install-banner';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { TripStatusTag } from '@/features/trips/trip-tags';
import { formatDayLong, formatDayShort, formatTime, plural } from '@/lib/format';
import { DRIVER_TRIPS_KEY, useDriverTrips } from './driver-api';
import { DriverHeader } from './driver-header';

const route = (t: DriverTrip) =>
  t.origin && t.destination ? `${t.origin} → ${t.destination}` : t.routeName;

const vehicle = (t: DriverTrip) =>
  t.vehicle
    ? [t.vehicle.internalNumber && `Int. ${t.vehicle.internalNumber}`, t.vehicle.plate]
        .filter(Boolean)
        .join(', ')
    : 'Sin vehículo';

function TodayCard({ trip }: { trip: DriverTrip }) {
  return (
    <Link
      href={`/driver/viajes/${trip.id}`}
      className="flex flex-col gap-3 rounded-xl border border-rule bg-paper p-4 transition-colors duration-[var(--dur-1)] hover:border-ink-3"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-display text-[40px] leading-none font-bold tabular">
          {formatTime(trip.departureAt)}
        </span>
        <TripStatusTag status={trip.status} />
      </div>
      <div>
        <p className="text-[18px] font-bold">
          {trip.lineCode} {route(trip)}
        </p>
        <p className="text-[14px] text-ink-3">
          {vehicle(trip)}, llega {formatTime(trip.arrivalAt)}
        </p>
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] text-ink-2">
          <strong className="text-ink tabular">{plural(trip.sold, 'pasajero')}</strong>,{' '}
          {trip.boardingFirst} suben en {trip.origin ?? 'la primera parada'}
        </p>
        <span className="inline-flex h-12 items-center gap-1 rounded-md bg-act px-4 font-semibold text-on-act">
          Abrir
          <ChevronRight aria-hidden className="size-5" />
        </span>
      </div>
    </Link>
  );
}

function UpcomingCard({ trip }: { trip: DriverTrip }) {
  return (
    <Link
      href={`/driver/viajes/${trip.id}`}
      className="flex min-h-[68px] items-center gap-4 rounded-xl border border-rule bg-paper px-4 py-3 hover:border-ink-3"
    >
      <span className="font-display text-[30px] leading-none font-bold tabular">
        {formatTime(trip.departureAt)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">
          {trip.lineCode} {route(trip)}
        </span>
        <span className="block text-[14px] text-ink-3">
          {formatDayShort(trip.serviceDate)}, {plural(trip.sold, 'pasajero')}
        </span>
      </span>
      <ChevronRight aria-hidden className="size-5 text-ink-3" />
    </Link>
  );
}

/** `/driver`: today's trips first, then the next days (docs/DESIGN.md §6.3, Hoy). */
export function TodayPage() {
  const { user } = useAuth();
  const query = useDriverTrips();
  const today = dateInBuenosAires();

  return (
    <>
      <DriverHeader
        title={`Hoy, ${formatDayLong(today)}`}
        sub={user?.fullName}
        refresh={[DRIVER_TRIPS_KEY]}
      />
      <main id="contenido" tabIndex={-1} className="flex flex-col gap-4 px-4 py-5">
        <InstallBanner app="driver" />
        {query.isPending ? (
          <div aria-busy="true" aria-label="Cargando tus viajes" className="flex flex-col gap-3">
            <div className="skeleton h-48 rounded-xl" />
            <div className="skeleton h-[68px] rounded-xl" />
          </div>
        ) : query.isError ? (
          <Sheet>
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </Sheet>
        ) : (
          <TripLists trips={query.data} today={today} />
        )}
      </main>
    </>
  );
}

function TripLists({ trips, today }: { trips: DriverTrip[]; today: string }) {
  const todays = trips.filter((t) => t.serviceDate === today);
  const next = trips.filter((t) => t.serviceDate !== today);
  if (trips.length === 0) {
    return (
      <Sheet>
        <EmptyState title="No tenés viajes">
          Cuando operaciones te asigne uno aparece acá. Revisá de nuevo más tarde.
        </EmptyState>
      </Sheet>
    );
  }
  return (
    <>
      {todays.length > 0 ? (
        todays.map((t) => <TodayCard key={t.id} trip={t} />)
      ) : (
        <p className="rounded-xl border border-rule bg-paper p-4 text-ink-2">
          Hoy no tenés viajes asignados.
        </p>
      )}
      {next.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="h2 mt-2">Próximos</h2>
          {next.map((t) => (
            <UpcomingCard key={t.id} trip={t} />
          ))}
        </section>
      ) : null}
    </>
  );
}
