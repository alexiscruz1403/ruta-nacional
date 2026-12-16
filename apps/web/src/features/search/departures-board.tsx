'use client';

import { SERVICE_LABELS, type ServiceKind, type TripOption, seatsLeft } from '@boleteria/shared';
import { ArrowRight, LoaderCircle } from 'lucide-react';
import Link, { useLinkStatus } from 'next/link';
import { useState } from 'react';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { Button } from '@/components/ui/button';
import { toQuery } from '@/lib/api-client';
import { arrivalDayNote, formatDuration, formatMoney, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';

const ROW = cn(
  'grid items-center gap-x-4 gap-y-3 px-4 py-4',
  "grid-cols-[auto_auto_auto_1fr] [grid-template-areas:'dep_arrow_arr_price'_'svc_svc_svc_svc'_'strip_strip_strip_strip'_'free_free_free_pick']",
  "min-[1081px]:grid-cols-[84px_116px_130px_minmax(0,1fr)_100px_130px_120px] min-[1081px]:[grid-template-areas:'dep_arr_svc_strip_free_price_pick'] min-[1081px]:gap-y-0",
);

/**
 * Departures board (docs/DESIGN.md §5.5): one row per trip on desktop, a minimal card on
 * smaller screens. Service pills filter on the client.
 */
export function DeparturesBoard({
  trips,
  passengers,
}: {
  trips: TripOption[];
  passengers: number;
}) {
  const services = [...new Set(trips.map((t) => t.service))];
  const [service, setService] = useState<ServiceKind | null>(null);
  const shown = service ? trips.filter((t) => t.service === service) : trips;

  return (
    <div className="flex flex-col gap-4">
      {services.length > 1 ? (
        <div role="group" aria-label="Filtrar por servicio" className="flex flex-wrap gap-2">
          {[null, ...services].map((s) => (
            <button
              key={s ?? 'all'}
              type="button"
              aria-pressed={service === s}
              onClick={() => setService(s)}
              className={cn(
                'h-8 rounded-full border px-3.5 text-[13px] font-semibold transition-colors duration-[var(--dur-1)]',
                service === s
                  ? 'border-ink bg-ink text-paper'
                  : 'border-rule-2 bg-paper text-ink-2 hover:border-ink-3',
              )}
            >
              {s ? SERVICE_LABELS[s] : 'Todos'}
            </button>
          ))}
        </div>
      ) : null}
      <div className="overflow-hidden rounded-lg border border-rule bg-paper">
        <div
          aria-hidden
          className={cn(ROW, 'hidden border-b border-rule bg-paper-2 py-2.5 min-[1081px]:grid')}
        >
          {['Sale', 'Llega', 'Servicio', 'Recorrido', 'Libres', 'Por pasajero', ''].map((h, i) => (
            <span key={i} className={cn('label-caps', i === 5 && 'text-right')}>
              {h}
            </span>
          ))}
        </div>
        <ul className="divide-y divide-rule">
          {shown.map((t) => (
            <DepartureRow key={t.tripId} trip={t} passengers={passengers} />
          ))}
        </ul>
      </div>
    </div>
  );
}

function DepartureRow({ trip, passengers }: { trip: TripOption; passengers: number }) {
  const left = seatsLeft(trip.freeSeats, passengers);
  const soldOut = left.kind === 'none';
  const from = trip.stops.findIndex((s) => s.stopOrder === trip.fromOrder);
  const to = trip.stops.findIndex((s) => s.stopOrder === trip.toOrder);
  const href = `/viaje/${trip.tripId}/asientos${toQuery({
    from: trip.fromOrder,
    to: trip.toOrder,
    passengers: Math.min(passengers, trip.freeSeats),
  })}`;
  const arrivalNote = arrivalDayNote(trip.departureAt, trip.arrivalAt);
  const origin = trip.stops[from]?.name ?? '';
  const destination = trip.stops[to]?.name ?? '';

  return (
    <li className={ROW}>
      <p className="[grid-area:dep]">
        <span className="sr-only">Sale </span>
        <span
          className={cn(
            'font-display text-[30px] font-bold leading-none tabular',
            soldOut && 'text-ink-3 line-through',
          )}
        >
          {formatTime(trip.departureAt)}
        </span>
      </p>
      {/* Mobile cards have no column headers: the arrow tells departure from arrival. */}
      <ArrowRight
        aria-hidden
        className="[grid-area:arrow] size-5 self-start mt-1.5 text-ink-3 min-[1081px]:hidden"
      />
      <p className="[grid-area:arr]">
        <span className="sr-only">Llega </span>
        <span
          className={cn(
            'font-display text-[30px] font-bold leading-none text-ink-2 tabular',
            soldOut && 'text-ink-3 line-through',
          )}
        >
          {formatTime(trip.arrivalAt)}
        </span>
        {arrivalNote ? <span className="block text-[13px] text-ink-3">{arrivalNote}</span> : null}
        <span className="block text-[13px] text-ink-3">{formatDuration(trip.durationMinutes)}</span>
      </p>
      <p className="[grid-area:svc] text-[13px] text-ink-2 min-[1081px]:text-[15px]">
        <span className="font-semibold text-ink">{SERVICE_LABELS[trip.service]}</span>
        <span className="block text-ink-3">
          {trip.lineCode} {trip.lineName}
        </span>
      </p>
      <RouteStrip
        variant="mini"
        className="[grid-area:strip] min-w-0"
        label={`Recorrido ${trip.routeName}: tramo ${origin} a ${destination}`}
        segment={from >= 0 && to >= 0 ? { from, to } : undefined}
        stops={trip.stops.map((s) => ({ key: String(s.stopOrder), name: s.city }))}
      />
      <p
        className={cn(
          '[grid-area:free] text-[15px]',
          left.kind === 'few' && 'font-semibold text-warn',
          left.kind === 'many' && 'text-ink-2',
        )}
      >
        {left.kind === 'short' ? (
          <span className="rounded-sm bg-warn-t px-2 py-0.5 text-[13px] font-semibold text-ink">
            {left.text}
          </span>
        ) : left.kind === 'none' ? (
          <span className="rounded-sm bg-paper-2 px-2 py-0.5 text-[13px] font-semibold text-ink-2">
            {left.text}
          </span>
        ) : (
          `${trip.freeSeats} ${left.text}`
        )}
      </p>
      <p className="[grid-area:price] text-right">
        <span className="font-display text-[24px] font-bold tabular">
          {formatMoney(trip.price)}
        </span>
        <span className="block text-[13px] text-ink-3 min-[1081px]:sr-only">por pasajero</span>
      </p>
      <div className="[grid-area:pick] justify-self-end">
        {soldOut ? (
          <Button variant="line" disabled>
            Sin lugar
          </Button>
        ) : (
          <Button asChild>
            <Link
              href={href}
              aria-label={`Elegir el viaje de las ${formatTime(trip.departureAt)} a ${destination}`}
            >
              <PickLabel />
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}

/** "Elegir", with a spinner while the seats page opens. */
function PickLabel() {
  const { pending } = useLinkStatus();
  return pending ? (
    <>
      <LoaderCircle aria-hidden className="animate-spin !size-4" />
      Abriendo…
    </>
  ) : (
    'Elegir'
  );
}
