'use client';

import {
  type CreateHoldInput,
  type HoldResult,
  MAX_PASSENGERS,
  type PickState,
  type PurchaseDetail,
  type SeatConflictDetails,
  SERVICE_LABELS,
  type TripSeat,
  type TripSeats,
  multiplyPrice,
  nextPick,
  segmentPrice,
} from '@boleteria/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { LoaderCircle, Minus, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { StepsBar } from '@/components/purchase-steps';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { SeatMap } from '@/components/seat-map/seat-map';
import { Button } from '@/components/ui/button';
import { RefreshButton } from '@/components/ui/refresh-button';
import { Notice } from '@/components/ui/notice';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { clearActiveHold, readActiveHold, saveActiveHold } from '@/features/checkout/active-hold';
import { CheckoutGrid } from '@/features/checkout/checkout-grid';
import { HoldClock } from '@/features/checkout/hold-clock';
import { PurchaseAside } from '@/features/checkout/purchase-aside';
import { purchaseKey } from '@/features/checkout/use-purchase';
import { useLiveSeats } from '@/features/trip-control/trip-control-api';
import { ApiRequestError, api, toQuery } from '@/lib/api-client';
import {
  dayOfInstant,
  describeDeparture,
  formatArrivalText,
  formatMoney,
  formatTime,
  plural,
} from '@/lib/format';
import { cn } from '@/lib/utils';

interface SeatSelectionProps {
  tripId: string;
  initialFrom: number | null;
  initialTo: number | null;
  initialPassengers: number;
  /** Came back from an expired hold (`?vencido=1`). */
  expired: boolean;
  /** Came back from a later step with the hold kept (`?compra=BL-…`). */
  initialPurchase: string | null;
}

/**
 * Segment and seats step (docs/DESIGN.md §5.1, §5.2, §6.1): pick the segment on the strip,
 * the seats on the map, and continue. Continuing creates the hold; a 409 shakes the seats
 * someone else just took and refreshes the map.
 */
export function SeatSelection({
  tripId,
  initialFrom,
  initialTo,
  initialPassengers,
  expired,
  initialPurchase,
}: SeatSelectionProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [chosen, setPick] = useState<PickState | null>(
    initialFrom && initialTo ? { from: initialFrom, to: initialTo, next: 'from' } : null,
  );
  const [passengers, setPassengers] = useState(initialPassengers);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [conflict, setConflict] = useState<{ seats: Set<number>; message: string } | null>(null);
  const [showExpired, setShowExpired] = useState(expired);
  const mapRef = useRef<HTMLDivElement>(null);
  const conflictRef = useRef<HTMLDivElement>(null);

  // The buyer's pending purchase in this tab, if any: going back from a later step (or with the
  // browser's back button) keeps the hold, and its seats are the buyer's own on the map.
  // sessionStorage only exists in the browser; the purchase is fetched after hydration anyway.
  const [ownCode, setOwnCode] = useState<string | null>(
    () =>
      initialPurchase ?? (typeof window === 'undefined' ? null : (readActiveHold()?.code ?? null)),
  );
  const own = useQuery({
    queryKey: purchaseKey(ownCode ?? ''),
    queryFn: () => api<PurchaseDetail>(`/purchases/${encodeURIComponent(ownCode!)}`),
    enabled: Boolean(ownCode),
    staleTime: 0,
    retry: false,
  });
  const ownPurchase = own.data?.status === 'PENDING_PAYMENT' ? own.data : undefined;
  const ownHere = ownPurchase?.trip.id === tripId ? ownPurchase : undefined;
  const ownSeats = useMemo(
    () =>
      new Set((ownHere?.tickets ?? []).filter((t) => t.status === 'HELD').map((t) => t.seatNumber)),
    [ownHere],
  );
  // A hold that ended (or a purchase this tab cannot read) is forgotten.
  const ownGone = Boolean(ownCode) && (own.isError || (own.data && !ownPurchase));
  useEffect(() => {
    if (ownGone && ownCode) clearActiveHold(ownCode);
  }, [ownGone, ownCode]);

  // Coming back to the hold: start from its segment, seats and passenger count (adjusted
  // while rendering, once per purchase).
  const [resumed, setResumed] = useState<string | null>(null);
  if (ownHere && resumed !== ownHere.code) {
    setResumed(ownHere.code);
    setPick({ from: ownHere.fromOrder, to: ownHere.toOrder, next: 'from' });
    setPassengers(Math.max(ownSeats.size, 1));
    setSelected(new Set(ownSeats));
  }

  // Without a segment in the URL, the first request asks for the whole route.
  const from = chosen?.from ?? 1;
  const to = chosen?.to ?? 0;
  const seats = useQuery({
    queryKey: ['trip-seats', tripId, from, to],
    queryFn: async () => {
      if (to > 0) return api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from, to })}`);
      // Learn the route from a two stop request, then ask for the whole route.
      const first = await api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from: 1, to: 2 })}`);
      const last = first.stops.at(-1)?.stopOrder ?? 2;
      return api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from: 1, to: last })}`);
    },
    placeholderData: keepPreviousOnline,
  });
  // Other buyers' holds and sales show up without reloading (Socket.IO, room trip:{id}).
  useLiveSeats(tripId);
  // The buyer's own held seats can be picked again.
  const asOwn = useMemo(
    () => (list: TripSeat[]) =>
      ownSeats.size === 0
        ? list
        : list.map((s) =>
            s.state === 'HELD' && ownSeats.has(s.number) ? { ...s, state: 'FREE' as const } : s,
          ),
    [ownSeats],
  );
  const data = useMemo(
    () => (seats.data ? { ...seats.data, seats: asOwn(seats.data.seats) } : undefined),
    [seats.data, asOwn],
  );

  // Without a segment in the URL, the one the API answered with.
  const pick: PickState | null =
    chosen ?? (data ? { from: data.from, to: data.to, next: 'from' } : null);

  // Keep the URL in step (without a server round trip), so a reload or the back button
  // returns to the same choice.
  const urlFrom = pick?.from;
  const urlTo = pick?.to;
  useEffect(() => {
    if (!urlFrom || !urlTo) return;
    const query = toQuery({ from: urlFrom, to: urlTo, passengers });
    window.history.replaceState(null, '', `/viaje/${tripId}/asientos${query}`);
  }, [tripId, urlFrom, urlTo, passengers]);

  // A seat that stopped being free on the new segment leaves the selection (adjusted while
  // rendering when fresh seats arrive).
  const fresh = seats.isPlaceholderData ? undefined : seats.data;
  const [checkedData, setCheckedData] = useState(fresh);
  if (fresh && fresh !== checkedData) {
    setCheckedData(fresh);
    const free = new Set(
      asOwn(fresh.seats)
        .filter((s) => s.state === 'FREE')
        .map((s) => s.number),
    );
    const kept = [...selected].filter((n) => free.has(n));
    if (kept.length !== selected.size) setSelected(new Set(kept));
  }

  const stops = data?.stops ?? [];
  const fromStop = stops.find((s) => s.stopOrder === pick?.from);
  const toStop = stops.find((s) => s.stopOrder === pick?.to);
  const price =
    fromStop && toStop ? segmentPrice(fromStop.fareFromStart, toStop.fareFromStart) : null;
  const missing = passengers - selected.size;
  const sorted = useMemo(() => [...selected].sort((a, b) => a - b), [selected]);

  const [navigating, startNavigation] = useTransition();
  const hold = useMutation({
    // With a hold on this trip, the same purchase changes its seats; otherwise a new one.
    mutationFn: (input: CreateHoldInput) =>
      ownHere
        ? api<HoldResult>(`/purchases/${encodeURIComponent(ownHere.code)}/holds`, {
            method: 'PUT',
            json: input,
          })
        : api<HoldResult>(`/trips/${tripId}/holds`, { method: 'POST', json: input }),
    onSuccess: (result) => {
      // A hold left on another trip is given back.
      if (ownPurchase && ownPurchase.code !== result.code) {
        void api(`/purchases/${encodeURIComponent(ownPurchase.code)}/holds`, {
          method: 'DELETE',
        }).catch(() => undefined);
      }
      saveActiveHold({ code: result.code, tripId });
      void queryClient.invalidateQueries({ queryKey: purchaseKey(result.code) });
      // The button keeps loading until the passengers page is ready.
      startNavigation(() => router.push(`/checkout/${result.code}`));
    },
    onError: (error) => {
      const details = error instanceof ApiRequestError ? error.body.details : undefined;
      const taken =
        error instanceof ApiRequestError && error.status === 409 && details
          ? new Set((details as SeatConflictDetails).seats ?? [])
          : new Set<number>();
      setConflict({
        seats: taken,
        message:
          error instanceof ApiRequestError
            ? error.message
            : 'No pudimos reservar los asientos. Probá de nuevo.',
      });
      if (taken.size > 0) {
        setSelected((current) => new Set([...current].filter((n) => !taken.has(n))));
      }
      void seats.refetch();
      requestAnimationFrame(() => conflictRef.current?.focus());
    },
  });
  const reserving = hold.isPending || navigating;
  const updating = seats.isPlaceholderData && seats.isFetching;

  if (seats.isError && !data) {
    const notForSale =
      seats.error instanceof ApiRequestError &&
      (seats.error.status === 404 || seats.error.status === 400);
    return (
      <div className="mx-auto w-full max-w-[1280px] px-4 py-8 sm:px-6">
        {notForSale ? (
          <EmptyState
            title="Este viaje no está a la venta"
            action={
              <Button asChild>
                <Link href="/">Buscar otro viaje</Link>
              </Button>
            }
          >
            Puede que ya haya salido o que lo hayan cancelado. Buscá otro horario.
          </EmptyState>
        ) : (
          <ErrorState error={seats.error} onRetry={() => void seats.refetch()} />
        )}
      </div>
    );
  }

  const onPickStop = (index: number) => {
    const stop = stops[index];
    if (!pick || !stop) return;
    const next = nextPick(pick, stop.stopOrder, stops);
    if (next) {
      setPick(next);
      setConflict(null);
    }
  };

  const onToggle = (seat: number) => {
    setConflict(null);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(seat)) {
        next.delete(seat);
      } else if (next.size >= passengers) {
        toast.warning(`Ya elegiste ${plural(passengers, 'asiento')}`, {
          description: 'Sumá un pasajero para elegir otro, o tocá uno elegido para soltarlo.',
        });
        return current;
      } else {
        next.add(seat);
      }
      return next;
    });
  };

  const changePassengers = (value: number) => {
    const count = Math.min(Math.max(value, 1), MAX_PASSENGERS);
    setPassengers(count);
    if (selected.size > count) setSelected(new Set(sorted.slice(0, count)));
  };

  const submit = () => {
    if (!fromStop || !toStop || missing > 0) return;
    // Nothing changed since the hold: straight back to the passengers.
    if (
      ownHere &&
      ownHere.fromOrder === fromStop.stopOrder &&
      ownHere.toOrder === toStop.stopOrder &&
      sorted.length === ownSeats.size &&
      sorted.every((n) => ownSeats.has(n))
    ) {
      startNavigation(() => router.push(`/checkout/${ownHere.code}`));
      return;
    }
    hold.mutate({ fromStopId: fromStop.stopId, toStopId: toStop.stopId, seats: sorted });
  };

  // Back to the results of this segment and day.
  const searchHref =
    fromStop && toStop
      ? `/buscar${toQuery({
          origin: fromStop.stopId,
          destination: toStop.stopId,
          date: dayOfInstant(fromStop.departureAt),
          passengers,
        })}`
      : undefined;

  const onOwnExpire = () => {
    if (!ownCode) return;
    clearActiveHold(ownCode);
    setOwnCode(null);
    setShowExpired(true);
    void seats.refetch();
  };

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6">
      <StepsBar current={2} back={searchHref} hrefs={{ 1: searchHref }} />
      {showExpired ? (
        <Notice
          tone="warn"
          title="Se liberaron tus asientos"
          action={
            <Button
              variant="line"
              size="sm"
              onClick={() => {
                setShowExpired(false);
                mapRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            >
              Volver a reservar
            </Button>
          }
        >
          Pasó el tiempo de la reserva. Elegí los asientos de nuevo para seguir.
        </Notice>
      ) : null}
      {ownHere ? (
        <Notice tone="info" title="Tus asientos siguen reservados">
          Podés cambiar el tramo o los asientos: la reserva se actualiza y mantiene el tiempo que le
          queda. Los datos de los pasajeros no se pierden.
        </Notice>
      ) : null}
      <CheckoutGrid
        clock={
          ownHere ? <HoldClock expiresAt={ownHere.expiresAt} onExpire={onOwnExpire} /> : undefined
        }
        aside={
          <PurchaseAside
            title={
              data && fromStop && toStop ? (
                <>
                  <p className="font-semibold">
                    {fromStop.name} a {toStop.name}
                  </p>
                  <p className="text-[13px] text-ink-3">
                    Sale {formatTime(fromStop.departureAt)}, llega{' '}
                    {formatArrivalText(fromStop.departureAt, toStop.arrivalAt)}
                  </p>
                </>
              ) : (
                <div className="skeleton h-10" />
              )
            }
            lines={[
              {
                label: 'Asientos',
                value: sorted.length > 0 ? sorted.join(', ') : 'Ninguno todavía',
              },
              ...(price ? [{ label: 'Por pasajero', value: formatMoney(price) }] : []),
            ]}
            total={price ? multiplyPrice(price, selected.size) : null}
          >
            <Button
              size="lg"
              className="w-full"
              disabled={missing > 0 || !price}
              needsConnection
              loading={reserving}
              onClick={submit}
            >
              {reserving
                ? 'Reservando…'
                : missing > 0
                  ? `Elegí ${plural(missing, 'asiento')} más`
                  : 'Cargar pasajeros'}
            </Button>
            <p className="text-center text-[13px] text-ink-3">
              Al seguir, reservamos tus asientos unos minutos mientras completás la compra.
            </p>
          </PurchaseAside>
        }
      >
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1">
            <h1 className="h1">
              {fromStop && toStop ? (
                <>
                  {fromStop.name} <span aria-hidden>→</span>
                  <span className="sr-only">a</span> {toStop.name}
                </>
              ) : (
                'Elegí tramo y asientos'
              )}
            </h1>
            {data && fromStop ? (
              <p className="text-ink-2">
                {describeDeparture(data.lineCode, fromStop.departureAt)},{' '}
                {SERVICE_LABELS[data.service]}
              </p>
            ) : (
              <div className="skeleton h-5 w-64" />
            )}
          </div>
          <RefreshButton keys={[['trip-seats', tripId]]} />
        </header>

        <section aria-labelledby="segment-title" className="flex flex-col gap-3">
          <h2 id="segment-title" className="label-caps">
            Tocá dónde subís y dónde bajás
          </h2>
          {data && pick ? (
            <RouteStrip
              label={`Recorrido ${data.routeName}: elegí la parada de ${pick.next === 'from' ? 'subida' : 'bajada'}`}
              stops={stops.map((s, i) => ({
                key: s.stopId,
                name: s.name,
                detail: formatTime(i === stops.length - 1 ? s.arrivalAt : s.departureAt),
                isTerminal: s.isTerminal,
              }))}
              segment={{
                from: stops.findIndex((s) => s.stopOrder === pick.from),
                to: stops.findIndex((s) => s.stopOrder === pick.to),
              }}
              onPick={onPickStop}
              canPick={(i) => {
                const s = stops[i];
                return Boolean(s && nextPick(pick, s.stopOrder, stops));
              }}
            />
          ) : (
            <div className="skeleton h-16" />
          )}
          <p className="text-[13px] text-ink-3" aria-live="polite">
            {pick?.next === 'to'
              ? 'Ahora tocá la parada donde bajás.'
              : 'El primer toque fija la subida y el segundo, la bajada.'}
          </p>
        </section>

        <section aria-labelledby="seats-title" className="flex flex-col gap-3" ref={mapRef}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="seats-title" className="label-caps">
              Elegí {plural(passengers, 'asiento')}
            </h2>
            <PassengerStepper value={passengers} onChange={changePassengers} />
          </div>
          {conflict ? (
            <Notice ref={conflictRef} tone="bad" title="No pudimos reservar">
              {conflict.seats.size > 0
                ? `${conflict.message} El plano ya está actualizado.`
                : conflict.message}
            </Notice>
          ) : null}
          {data ? (
            <div
              aria-busy={seats.isFetching}
              className="relative rounded-lg border border-rule bg-paper p-4"
            >
              {/* A new segment shows the previous map until its seats arrive: dim it. */}
              <div
                inert={updating}
                className={cn(
                  'transition-opacity duration-[var(--dur-2)]',
                  updating && 'opacity-40',
                )}
              >
                <SeatMap
                  decks={data.decks}
                  seats={data.seats}
                  selected={selected}
                  onToggle={onToggle}
                  conflict={conflict?.seats}
                />
              </div>
              {updating ? (
                <p
                  role="status"
                  className="absolute inset-x-0 top-6 mx-auto flex w-fit items-center gap-2 rounded-md bg-paper px-4 py-2 font-semibold shadow-pop"
                >
                  <LoaderCircle aria-hidden className="size-4 animate-spin" />
                  Actualizando asientos…
                </p>
              ) : null}
            </div>
          ) : (
            <div className="skeleton h-72" />
          )}
        </section>
      </CheckoutGrid>
    </div>
  );
}

function PassengerStepper({ value, onChange }: { value: number; onChange(value: number): void }) {
  return (
    <div role="group" aria-label="Pasajeros" className="flex items-center gap-2">
      <span className="text-[13px] font-semibold text-ink-2">Pasajeros</span>
      <Button
        variant="line"
        size="icon"
        className="size-9"
        aria-label="Un pasajero menos"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus aria-hidden />
      </Button>
      <output
        aria-live="polite"
        className="w-6 text-center font-display text-[20px] font-bold tabular"
      >
        {value}
      </output>
      <Button
        variant="line"
        size="icon"
        className="size-9"
        aria-label="Un pasajero más"
        disabled={value >= MAX_PASSENGERS}
        onClick={() => onChange(value + 1)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  );
}
