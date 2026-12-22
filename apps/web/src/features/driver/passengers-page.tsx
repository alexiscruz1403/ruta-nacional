'use client';

import { type BoardingStatus, type TripPassenger, type TripPassengers } from '@boleteria/shared';
import { Check, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { TabFade } from '@/components/ui/tab-fade';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { BoardingStatusTag } from '@/features/trips/trip-tags';
import { ApiRequestError } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { passengersKey, useTripPassengers } from './driver-api';
import { useSetBoarding } from './offline-provider';
import { DriverHeader } from './driver-header';
import { type PassengerTab, filterPassengers, passengerName, tabCounts } from './passenger-filter';
import { useCurrentStop } from './use-current-stop';

const TABS: { value: PassengerTab; label: string }[] = [
  { value: 'up', label: 'Suben' },
  { value: 'down', label: 'Bajan' },
  { value: 'board', label: 'A bordo' },
];

const EMPTY: Record<PassengerTab, string> = {
  up: 'No hay boletos que suban en esta parada. Probá con otra.',
  down: 'Nadie baja en esta parada. Probá con otra.',
  board: 'Todavía no hay pasajeros a bordo.',
};

/** `/driver/viajes/[id]/pasajeros`: by stop, with manual boarding (docs/DESIGN.md §6.3). */
export function PassengersPage({ tripId }: { tripId: string }) {
  const query = useTripPassengers(tripId);
  const sub = query.data
    ? `${query.data.counts.boarded} a bordo, ${query.data.counts.sold} vendidos`
    : undefined;
  return (
    <>
      <DriverHeader
        title="Pasajeros"
        sub={sub}
        back={`/driver/viajes/${tripId}`}
        refresh={[passengersKey(tripId)]}
      />
      <main id="contenido" tabIndex={-1} className="flex flex-col gap-3 px-4 py-5">
        {query.isPending ? (
          <div aria-busy="true" aria-label="Cargando los pasajeros" className="flex flex-col gap-3">
            <div className="skeleton h-[52px] rounded-md" />
            <div className="skeleton h-11 rounded-md" />
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="skeleton h-[68px] rounded-md" />
            ))}
          </div>
        ) : query.isError ? (
          <Sheet>
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          </Sheet>
        ) : (
          <PassengerList tripId={tripId} data={query.data} />
        )}
      </main>
    </>
  );
}

function PassengerList({ tripId, data }: { tripId: string; data: TripPassengers }) {
  const [stopOrder, setStop] = useCurrentStop(
    tripId,
    data.stops.map((s) => s.stopOrder),
    data.currentStopOrder,
  );
  const [tab, setTab] = useState<PassengerTab>('up');
  const [search, setSearch] = useState('');
  const setBoarding = useSetBoarding(tripId);
  if (stopOrder === null) return null;

  const counts = tabCounts(data.passengers, stopOrder);
  const rows = filterPassengers(data.passengers, { tab, stopOrder, query: search });
  const open = data.closedReason === null;

  const change = (p: TripPassenger, status: BoardingStatus, done: string) =>
    setBoarding.mutate(
      // Boarding from this list happens where the driver is standing.
      {
        code: p.code,
        status,
        ...(status === 'BOARDED' && p.boardingStatus === 'PENDING' ? { stopOrder } : {}),
      },
      {
        onSuccess: (result) =>
          toast(done, {
            description: `Asiento ${p.seatNumber}, ${passengerName(p)}.${result.queued ? ' Se envía cuando vuelva la señal.' : ''}`,
          }),
        onError: (error) =>
          toast.error('No pudimos guardar el cambio', {
            description: error instanceof ApiRequestError ? error.message : 'Probá de nuevo.',
          }),
      },
    );

  return (
    <>
      <label htmlFor="stop" className="sr-only">
        Parada
      </label>
      <Select
        id="stop"
        value={stopOrder}
        onChange={(e) => setStop(Number(e.target.value))}
        className="h-[52px] text-[17px] font-semibold"
      >
        {data.stops.map((s) => (
          <option key={s.stopOrder} value={s.stopOrder}>
            {s.name}
          </option>
        ))}
      </Select>

      <div
        role="tablist"
        aria-label="Lista"
        className="grid grid-cols-3 rounded-md border border-rule-2 bg-paper p-0.5"
      >
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => setTab(t.value)}
            className={cn(
              'h-11 rounded-sm text-[15px] font-semibold',
              tab === t.value ? 'bg-act text-on-act' : 'text-ink-2 hover:bg-paper-2',
            )}
          >
            {t.label} ({counts[t.value]})
          </button>
        ))}
      </div>

      <div className="relative">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-3"
        />
        <label htmlFor="pax-search" className="sr-only">
          Buscar por asiento, nombre o DNI
        </label>
        <Input
          id="pax-search"
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Asiento, nombre o DNI"
          className="h-12 pl-10"
        />
      </div>

      {!open ? (
        <Notice tone="warn" title="Embarque cerrado">
          {data.closedReason}
        </Notice>
      ) : null}

      <Sheet className="overflow-hidden">
        <TabFade value={tab}>
          {rows.length === 0 ? (
            <EmptyState title={search ? 'Sin resultados' : 'Nadie en esta lista'}>
              {search ? 'Probá con otro asiento, nombre o DNI.' : EMPTY[tab]}
            </EmptyState>
          ) : (
            <div role="tabpanel" aria-label={TABS.find((t) => t.value === tab)!.label}>
              <ul>
                {rows.map((p) => (
                  <li
                    key={p.code}
                    className="flex min-h-[68px] items-center gap-3 border-t border-rule px-3 py-2 first:border-t-0"
                  >
                    <span className="grid size-12 shrink-0 place-items-center rounded-md bg-paper-2 font-display text-[26px] font-bold tabular">
                      {p.seatNumber}
                    </span>
                    <span className="min-w-0 flex-1">
                      <b className="block truncate">{passengerName(p)}</b>
                      <span className="block truncate text-[13px] text-ink-3">
                        {p.docNumber ? `${p.docType ?? 'Doc.'} ${p.docNumber}, ` : ''}
                        {p.origin} → {p.destination}
                      </span>
                      <BoardingStatusTag status={p.boardingStatus} />
                    </span>
                    {open ? (
                      <RowAction p={p} tab={tab} busy={setBoarding.isPending} onChange={change} />
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TabFade>
      </Sheet>
    </>
  );
}

function RowAction({
  p,
  tab,
  busy,
  onChange,
}: {
  p: TripPassenger;
  tab: PassengerTab;
  busy: boolean;
  onChange(p: TripPassenger, status: BoardingStatus, done: string): void;
}) {
  if (p.boardingStatus === 'PENDING' || p.boardingStatus === 'NO_SHOW') {
    return (
      <Button
        className="h-12"
        disabled={busy}
        onClick={() => onChange(p, 'BOARDED', 'Marcado a bordo')}
      >
        <Check aria-hidden />
        Subió
      </Button>
    );
  }
  if (p.boardingStatus === 'BOARDED' && tab === 'down') {
    return (
      <Button
        variant="line"
        className="h-12"
        disabled={busy}
        onClick={() => onChange(p, 'ALIGHTED', 'Bajada registrada')}
      >
        Bajó
      </Button>
    );
  }
  return (
    <Button
      variant="quiet"
      className="h-12"
      disabled={busy}
      onClick={() =>
        onChange(p, p.boardingStatus === 'ALIGHTED' ? 'BOARDED' : 'PENDING', 'Cambio deshecho')
      }
    >
      Deshacer
    </Button>
  );
}
