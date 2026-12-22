'use client';

import { MAX_PASSENGERS } from '@boleteria/shared';
import { ArrowLeftRight, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { type PickedStop, StopCombobox } from '@/features/stops/stop-combobox';
import { toQuery } from '@/lib/api-client';
import { dayOfInstant } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useSearchNavigation } from './search-navigation';

export interface TripFinderValues {
  origin: PickedStop | null;
  destination: PickedStop | null;
  date: string;
  passengers: number;
}

const cellLabel = 'mb-1.5 block text-[13px] font-semibold text-on-shell-2';

/**
 * Six cell search (docs/DESIGN.md §6.1): Sube en, ⇄, Baja en, Fecha, Pasajeros, Buscar.
 * Lives on the shell band of the home and the results page.
 */
export function TripFinder({ initial }: { initial?: Partial<TripFinderValues> }) {
  const router = useRouter();
  const nav = useSearchNavigation();
  const [navigating, startTransition] = useTransition();
  const searching = navigating || Boolean(nav?.pending);
  const today = dayOfInstant(new Date().toISOString());
  const [origin, setOrigin] = useState<PickedStop | null>(initial?.origin ?? null);
  const [destination, setDestination] = useState<PickedStop | null>(initial?.destination ?? null);
  const [date, setDate] = useState(initial?.date && initial.date >= today ? initial.date : today);
  // Text so the field can be cleared while typing (validated on submit).
  const [passengers, setPassengers] = useState(String(initial?.passengers ?? 1));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const count = Number(passengers);
    if (!origin || !destination) return setError('Elegí dónde subís y dónde bajás.');
    if (origin.id === destination.id)
      return setError('El origen y el destino son la misma parada.');
    if (!date || date < today) return setError('Elegí una fecha desde hoy en adelante.');
    if (!Number.isInteger(count) || count < 1 || count > MAX_PASSENGERS) {
      return setError(`Pueden viajar de 1 a ${MAX_PASSENGERS} pasajeros por compra.`);
    }
    setError(null);
    const href = `/buscar${toQuery({ origin: origin.id, destination: destination.id, date, passengers: count })}`;
    // On the results page the search shows its skeleton; elsewhere the button keeps loading.
    if (nav) nav.navigate(href);
    else startTransition(() => router.push(href));
  };

  const swap = () => {
    setOrigin(destination);
    setDestination(origin);
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Buscar pasajes" className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] lg:grid-cols-[1fr_auto_1fr_170px_120px_auto] lg:items-end">
        <StopCombobox
          label="Sube en"
          placeholder="Ciudad o terminal"
          showLabel
          selected={origin}
          onPick={(s) => setOrigin({ id: s.id, name: s.name, city: s.city })}
          className="[&>label]:text-on-shell-2"
        />
        <Button
          type="button"
          variant="quiet"
          size="icon"
          onClick={swap}
          aria-label="Invertir origen y destino"
          className="self-end text-on-shell hover:bg-on-shell/10 hover:text-on-shell max-md:justify-self-end max-md:-my-2 max-md:rotate-90"
        >
          <ArrowLeftRight aria-hidden />
        </Button>
        <StopCombobox
          label="Baja en"
          placeholder="Ciudad o terminal"
          showLabel
          selected={destination}
          onPick={(s) => setDestination({ id: s.id, name: s.name, city: s.city })}
          className="[&>label]:text-on-shell-2"
        />
        <div className="grid grid-cols-2 gap-3 md:col-span-3 lg:contents">
          <div>
            <label htmlFor="finder-date" className={cellLabel}>
              Fecha
            </label>
            <Input
              id="finder-date"
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="finder-passengers" className={cellLabel}>
              Pasajeros
            </label>
            <Input
              id="finder-passengers"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_PASSENGERS}
              value={passengers}
              onChange={(e) => setPassengers(e.target.value)}
            />
          </div>
        </div>
        <Button
          type="submit"
          variant="signal"
          size="lg"
          className={cn('h-[42px] md:col-span-3 lg:col-span-1')}
          needsConnection
          loading={searching}
        >
          {searching ? null : <Search aria-hidden />}
          {searching ? 'Buscando…' : 'Buscar'}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-signal">
          {error}
        </p>
      ) : null}
    </form>
  );
}
