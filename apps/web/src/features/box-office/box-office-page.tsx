'use client';

import {
  type BoxOfficePaymentInput,
  DOC_TYPES,
  DOC_TYPE_LABELS,
  type DocType,
  type HoldResult,
  MAX_PASSENGERS,
  type Paginated,
  type PickState,
  type PurchaseDetail,
  type SeatConflictDetails,
  type TripSeat,
  type TripSeats,
  type TripSummary,
  boxOfficePaymentSchema,
  changeDue,
  dateInBuenosAires,
  emailSchema,
  fromCents,
  multiplyPrice,
  nextPick,
  passengerSchema,
  segmentPrice,
  toCents,
} from '@boleteria/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CreditCard } from 'lucide-react';
import { type ReactNode, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { SeatMap } from '@/components/seat-map/seat-map';
import { Button } from '@/components/ui/button';
import { Field, Input, InputAddon, Select } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { PageHeader } from '@/components/ui/page-header';
import { Segmented } from '@/components/ui/segmented';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { HoldClock } from '@/features/checkout/hold-clock';
import { purchaseKey } from '@/features/checkout/use-purchase';
import { useLiveSeats } from '@/features/trip-control/trip-control-api';
import { ApiRequestError, api, toQuery } from '@/lib/api-client';
import { formatMoney, formatTime, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SaleDialog } from './sale-dialog';

interface PassengerDraft {
  firstName: string;
  lastName: string;
  docType: DocType;
  docNumber: string;
}

const EMPTY: PassengerDraft = { firstName: '', lastName: '', docType: 'DNI', docNumber: '' };

type Method = BoxOfficePaymentInput['method'];

/** What the cash handed over is short of the total. */
function missingCash(total: string | null, payment: BoxOfficePaymentInput | undefined): string {
  const received = payment?.method === 'CASH' ? payment.amountReceived : '0';
  return fromCents(Math.max(0, toCents(total ?? '0') - toCents(received)));
}

/**
 * `/admin/ventanilla` (docs/DESIGN.md §6.2): trip and segment, seats and passengers in three
 * numbered steps, and the payment panel (cash with change or card) on the right from 1320 px.
 */
export function BoxOfficePage() {
  const queryClient = useQueryClient();
  const [day, setDay] = useState(() => dateInBuenosAires());
  const [tripId, setTripId] = useState<string | null>(null);
  const [pick, setPick] = useState<PickState | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [code, setCode] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, PassengerDraft>>({});
  const [email, setEmail] = useState('');
  const [method, setMethod] = useState<Method>('CASH');
  const [received, setReceived] = useState('');
  const [operation, setOperation] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [sold, setSold] = useState<PurchaseDetail | null>(null);
  const conflictRef = useRef<HTMLDivElement>(null);

  const trips = useQuery({
    queryKey: ['trips', 'box-office', day],
    queryFn: () =>
      api<Paginated<TripSummary>>(
        `/trips${toQuery({ from: day, to: day, status: 'SCHEDULED', limit: 100 })}`,
      ),
    placeholderData: keepPreviousData,
  });
  // Trips that already left are not for sale (the page is short lived: load time is enough).
  const [loadedAt] = useState(() => Date.now());
  const upcoming = (trips.data?.data ?? []).filter(
    (t) => new Date(t.departureAt).getTime() > loadedAt,
  );
  // Without a vehicle there is no seat map: the trip is not on sale yet.
  const openTrips = upcoming.filter((t) => t.vehicle);
  const withoutVehicle = upcoming.length - openTrips.length;

  const purchase = useQuery({
    queryKey: purchaseKey(code ?? ''),
    queryFn: () => api<PurchaseDetail>(`/purchases/${encodeURIComponent(code!)}`),
    enabled: Boolean(code),
  });
  const held = purchase.data?.status === 'PENDING_PAYMENT' ? purchase.data : undefined;
  const heldSeats = useMemo(
    () =>
      new Set((held?.tickets ?? []).filter((t) => t.status === 'HELD').map((t) => t.seatNumber)),
    [held],
  );

  const from = pick?.from ?? 1;
  const to = pick?.to ?? 0;
  const seats = useQuery({
    queryKey: ['trip-seats', tripId, from, to],
    queryFn: async () => {
      if (to > 0) return api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from, to })}`);
      const first = await api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from: 1, to: 2 })}`);
      const last = first.stops.at(-1)?.stopOrder ?? 2;
      return api<TripSeats>(`/trips/${tripId}/seats${toQuery({ from: 1, to: last })}`);
    },
    enabled: Boolean(tripId),
    placeholderData: keepPreviousData,
  });
  useLiveSeats(tripId);
  // The seats held by this sale can be picked again.
  const mapSeats = useMemo<TripSeat[]>(
    () =>
      (seats.data?.seats ?? []).map((s) =>
        s.state === 'HELD' && heldSeats.has(s.number) ? { ...s, state: 'FREE' as const } : s,
      ),
    [seats.data, heldSeats],
  );
  const current: PickState | null =
    pick ?? (seats.data ? { from: seats.data.from, to: seats.data.to, next: 'from' } : null);
  const stops = seats.data?.stops ?? [];
  const fromStop = stops.find((s) => s.stopOrder === current?.from);
  const toStop = stops.find((s) => s.stopOrder === current?.to);
  const price =
    fromStop && toStop ? segmentPrice(fromStop.fareFromStart, toStop.fareFromStart) : null;
  const sorted = [...selected].sort((a, b) => a - b);
  const sameAsHold =
    held &&
    fromStop &&
    toStop &&
    held.fromOrder === fromStop.stopOrder &&
    held.toOrder === toStop.stopOrder &&
    sorted.length === heldSeats.size &&
    sorted.every((n) => heldSeats.has(n));

  const release = async () => {
    if (!code) return;
    await api(`/purchases/${encodeURIComponent(code)}/holds`, { method: 'DELETE' }).catch(
      () => undefined,
    );
  };

  const reset = (keepTrip: boolean) => {
    setCode(null);
    setDrafts({});
    setEmail('');
    setReceived('');
    setOperation('');
    setSubmitted(false);
    setConflict(null);
    setSelected(new Set());
    if (!keepTrip) {
      setTripId(null);
      setPick(null);
    }
  };

  const hold = useMutation({
    mutationFn: () => {
      const input = { fromStopId: fromStop!.stopId, toStopId: toStop!.stopId, seats: sorted };
      return code && held
        ? api<HoldResult>(`/purchases/${encodeURIComponent(code)}/holds`, {
            method: 'PUT',
            json: input,
          })
        : api<HoldResult>(`/trips/${tripId}/holds`, {
            method: 'POST',
            json: { ...input, channel: 'BOX_OFFICE' },
          });
    },
    onSuccess: async (result) => {
      setConflict(null);
      setCode(result.code);
      await queryClient.invalidateQueries({ queryKey: purchaseKey(result.code) });
      void seats.refetch();
    },
    onError: (error) => {
      const details = error instanceof ApiRequestError ? error.body.details : undefined;
      const taken =
        error instanceof ApiRequestError && error.status === 409 && details
          ? new Set((details as SeatConflictDetails).seats ?? [])
          : new Set<number>();
      if (taken.size) setSelected((s) => new Set([...s].filter((n) => !taken.has(n))));
      setConflict(
        error instanceof ApiRequestError ? error.message : 'No pudimos reservar. Probá de nuevo.',
      );
      void seats.refetch();
      requestAnimationFrame(() => conflictRef.current?.focus());
    },
  });

  // Step 3 and the payment: what the API will receive.
  const heldTickets = (held?.tickets ?? [])
    .filter((t) => t.status === 'HELD')
    .sort((a, b) => a.seatNumber - b.seatNumber);
  const passengerChecks = heldTickets.map((t) =>
    passengerSchema.safeParse({ ticketCode: t.code, ...(drafts[t.code] ?? EMPTY) }),
  );
  const emailCheck = email.trim() ? emailSchema.safeParse(email) : null;
  const payment = boxOfficePaymentSchema.safeParse(
    method === 'CASH'
      ? { method, amountReceived: received }
      : { method, operationNumber: operation },
  );
  const total = held?.total ?? (price ? multiplyPrice(price, selected.size) : null);
  const change =
    method === 'CASH' && payment.success && payment.data.method === 'CASH' && total
      ? changeDue(total, payment.data.amountReceived)
      : null;
  const short = method === 'CASH' && payment.success && total !== null && change === null;

  const charge = useMutation({
    mutationFn: async () => {
      await api<PurchaseDetail>(`/purchases/${encodeURIComponent(code!)}/passengers`, {
        method: 'PUT',
        json: {
          buyerEmail: emailCheck?.success ? emailCheck.data : undefined,
          passengers: passengerChecks.map((c) => c.data!),
        },
      });
      return api<PurchaseDetail>(`/purchases/${encodeURIComponent(code!)}/box-office-payment`, {
        method: 'POST',
        json: payment.data,
      });
    },
    onSuccess: (result) => {
      setSold(result);
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
      void queryClient.invalidateQueries({ queryKey: ['trip-seats', tripId] });
    },
  });

  const submitCharge = () => {
    setSubmitted(true);
    const ok =
      held &&
      sameAsHold &&
      passengerChecks.every((c) => c.success) &&
      (!emailCheck || emailCheck.success) &&
      payment.success &&
      !short;
    if (ok) charge.mutate();
    else toast.warning('Revisá los datos marcados antes de cobrar.');
  };

  const onToggle = (seat: number) => {
    setConflict(null);
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(seat)) next.delete(seat);
      else if (next.size >= MAX_PASSENGERS) {
        toast.warning(`Podés vender hasta ${MAX_PASSENGERS} asientos por compra.`);
        return cur;
      } else next.add(seat);
      return next;
    });
  };

  const issue = (i: number, field: keyof PassengerDraft) => {
    const check = passengerChecks[i];
    if (!submitted || !check || check.success) return undefined;
    return check.error.issues.find((x) => x.path[0] === field)?.message;
  };

  return (
    <>
      <PageHeader
        title="Ventanilla"
        description="Vendé pasajes en la sucursal: elegí el viaje, el tramo y los asientos, cargá los pasajeros y cobrá."
      />
      <div className="grid items-start gap-6 min-[1320px]:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-6">
          {/* 1. Trip and segment */}
          <Step n={1} title="Viaje y tramo">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Día">
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    value={day}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      void release();
                      reset(false);
                      setDay(e.target.value);
                    }}
                    className="w-auto"
                  />
                )}
              </Field>
            </div>
            {trips.isError ? (
              <ErrorState error={trips.error} onRetry={() => void trips.refetch()} />
            ) : !trips.data ? (
              <div className="skeleton h-24" />
            ) : openTrips.length === 0 ? (
              <EmptyState title="No hay viajes a la venta">
                {withoutVehicle > 0
                  ? `Hay ${plural(withoutVehicle, 'viaje')} sin vehículo asignado: se venden cuando operaciones les asigne uno.`
                  : 'No quedan viajes programados para ese día. Probá con otra fecha.'}
              </EmptyState>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Viajes del día">
                {openTrips.map((t) => {
                  const active = t.id === tripId;
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          if (active) return;
                          void release();
                          reset(false);
                          setTripId(t.id);
                        }}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-md border px-3 py-2.5 text-left transition-colors duration-[var(--dur-1)]',
                          active
                            ? 'border-act bg-act-tint'
                            : 'border-rule bg-paper hover:border-ink-3',
                        )}
                      >
                        <span className="font-display text-[22px] font-bold tabular">
                          {formatTime(t.departureAt)}
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold">{t.lineCode}</span>
                          <span className="block truncate text-[13px] text-ink-3">
                            {t.origin && t.destination
                              ? `${t.origin} a ${t.destination}`
                              : t.routeName}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {withoutVehicle > 0 && openTrips.length > 0 ? (
              <p className="text-[13px] text-ink-3">
                {plural(withoutVehicle, 'viaje')} sin vehículo asignado no{' '}
                {withoutVehicle === 1 ? 'aparece' : 'aparecen'}: se venden cuando tengan uno.
              </p>
            ) : null}
            {tripId && seats.isError && !seats.data ? (
              <ErrorState error={seats.error} onRetry={() => void seats.refetch()} />
            ) : tripId && seats.data && current ? (
              <div className="flex flex-col gap-2">
                <RouteStrip
                  label={`Recorrido ${seats.data.routeName}: elegí la parada de ${current.next === 'from' ? 'subida' : 'bajada'}`}
                  stops={stops.map((s, i) => ({
                    key: s.stopId,
                    name: s.name,
                    detail: formatTime(i === stops.length - 1 ? s.arrivalAt : s.departureAt),
                    isTerminal: s.isTerminal,
                  }))}
                  segment={{
                    from: stops.findIndex((s) => s.stopOrder === current.from),
                    to: stops.findIndex((s) => s.stopOrder === current.to),
                  }}
                  onPick={(index) => {
                    const stop = stops[index];
                    const next = stop ? nextPick(current, stop.stopOrder, stops) : null;
                    if (next) setPick(next);
                  }}
                  canPick={(i) => {
                    const s = stops[i];
                    return Boolean(s && nextPick(current, s.stopOrder, stops));
                  }}
                />
                <p className="text-[13px] text-ink-3" aria-live="polite">
                  {current.next === 'to'
                    ? 'Ahora tocá la parada donde baja.'
                    : 'El primer toque fija la subida y el segundo, la bajada.'}
                </p>
              </div>
            ) : tripId ? (
              <div className="skeleton h-16" />
            ) : null}
          </Step>

          {/* 2. Seats */}
          <Step n={2} title="Asientos" disabled={!tripId}>
            {conflict ? (
              <Notice ref={conflictRef} tone="bad" title="No pudimos reservar">
                {conflict}
              </Notice>
            ) : null}
            {tripId && seats.data ? (
              <>
                <div className="rounded-lg border border-rule bg-paper p-4">
                  <SeatMap
                    decks={seats.data.decks}
                    seats={mapSeats}
                    selected={selected}
                    onToggle={onToggle}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant={sameAsHold ? 'line' : 'act'}
                    disabled={selected.size === 0 || !price || Boolean(sameAsHold)}
                    loading={hold.isPending}
                    onClick={() => hold.mutate()}
                  >
                    {hold.isPending
                      ? 'Reservando…'
                      : held
                        ? 'Actualizar la reserva'
                        : `Reservar ${plural(selected.size, 'asiento')}`}
                  </Button>
                  {held ? (
                    <HoldClock
                      expiresAt={held.expiresAt}
                      onExpire={() => {
                        reset(true);
                        toast.warning('Se venció la reserva: elegí los asientos de nuevo.');
                        void seats.refetch();
                      }}
                    />
                  ) : null}
                  {held ? (
                    <Button
                      variant="quiet"
                      onClick={() => {
                        void release().then(() => seats.refetch());
                        reset(true);
                      }}
                    >
                      Liberar asientos
                    </Button>
                  ) : null}
                </div>
              </>
            ) : tripId && seats.isError ? null : tripId ? (
              <div className="skeleton h-72" />
            ) : (
              <p className="text-ink-3">Elegí un viaje para ver el plano.</p>
            )}
          </Step>

          {/* 3. Passengers */}
          <Step n={3} title="Pasajeros" disabled={!held}>
            {held ? (
              <>
                {heldTickets.map((t, i) => {
                  const d = drafts[t.code] ?? EMPTY;
                  const set = (patch: Partial<PassengerDraft>) =>
                    setDrafts((prev) => ({ ...prev, [t.code]: { ...d, ...patch } }));
                  return (
                    <fieldset
                      key={t.code}
                      className="grid gap-3 rounded-lg border border-rule bg-paper p-4 sm:grid-cols-2"
                    >
                      <legend className="px-1 font-semibold">Asiento {t.seatNumber}</legend>
                      <Field label="Nombre" error={issue(i, 'firstName')}>
                        {(props) => (
                          <Input
                            {...props}
                            autoComplete="off"
                            value={d.firstName}
                            onChange={(e) => set({ firstName: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Apellido" error={issue(i, 'lastName')}>
                        {(props) => (
                          <Input
                            {...props}
                            autoComplete="off"
                            value={d.lastName}
                            onChange={(e) => set({ lastName: e.target.value })}
                          />
                        )}
                      </Field>
                      <Field label="Documento" error={issue(i, 'docType')}>
                        {(props) => (
                          <Select
                            {...props}
                            value={d.docType}
                            onChange={(e) => set({ docType: e.target.value as DocType })}
                          >
                            {DOC_TYPES.map((x) => (
                              <option key={x} value={x}>
                                {DOC_TYPE_LABELS[x]}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field label="Número" error={issue(i, 'docNumber')}>
                        {(props) => (
                          <Input
                            {...props}
                            autoComplete="off"
                            inputMode={d.docType === 'DNI' ? 'numeric' : 'text'}
                            value={d.docNumber}
                            onChange={(e) => set({ docNumber: e.target.value })}
                          />
                        )}
                      </Field>
                    </fieldset>
                  );
                })}
                <Field
                  label="Email del comprador (opcional)"
                  hint="Si lo cargás, le mandamos los boletos en PDF."
                  error={
                    submitted && emailCheck && !emailCheck.success
                      ? emailCheck.error.issues[0]?.message
                      : undefined
                  }
                  className="max-w-[420px]"
                >
                  {(props) => (
                    <Input
                      {...props}
                      type="email"
                      autoComplete="off"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  )}
                </Field>
              </>
            ) : (
              <p className="text-ink-3">Reservá los asientos para cargar los pasajeros.</p>
            )}
          </Step>
        </div>

        {/* Payment panel: sticky on the right from 1320 px, under the steps below. */}
        <aside
          aria-labelledby="charge-title"
          className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5 min-[1320px]:sticky min-[1320px]:top-[calc(var(--shell-h)+16px)]"
        >
          <h2 id="charge-title" className="h2">
            Cobro
          </h2>
          {fromStop && toStop && tripId ? (
            <p className="text-ink-2">
              {fromStop.name} a {toStop.name}, sale {formatTime(fromStop.departureAt)}
            </p>
          ) : null}
          <dl className="flex flex-col gap-1.5 text-[15px]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-3">Asientos</dt>
              <dd className="tabular">{sorted.length ? sorted.join(', ') : 'Ninguno'}</dd>
            </div>
            {price ? (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-3">Por pasajero</dt>
                <dd className="tabular">{formatMoney(price)}</dd>
              </div>
            ) : null}
            <div className="flex items-baseline justify-between gap-3 border-t-2 border-ink pt-2">
              <dt className="font-semibold">Total</dt>
              <dd className="font-display text-[28px] font-bold tabular">
                {total ? formatMoney(total) : '$ 0'}
              </dd>
            </div>
          </dl>

          <Segmented<Method>
            label="Medio de pago"
            value={method}
            onChange={setMethod}
            options={[
              {
                value: 'CASH',
                label: (
                  <>
                    <Banknote aria-hidden className="size-4" />
                    Efectivo
                  </>
                ),
              },
              {
                value: 'CARD',
                label: (
                  <>
                    <CreditCard aria-hidden className="size-4" />
                    Tarjeta
                  </>
                ),
              },
            ]}
          />
          {method === 'CASH' ? (
            <>
              <Field
                label="Recibido"
                error={
                  submitted && !payment.success
                    ? payment.error.issues[0]?.message
                    : submitted && short
                      ? `Faltan ${formatMoney(missingCash(total, payment.data))}.`
                      : undefined
                }
              >
                {(props) => (
                  <InputAddon
                    {...props}
                    addon="ARS"
                    inputMode="decimal"
                    autoComplete="off"
                    value={received}
                    onChange={(e) => setReceived(e.target.value)}
                  />
                )}
              </Field>
              <p className="flex items-baseline justify-between rounded-md bg-paper-2 px-3 py-2">
                <span className="font-semibold">Vuelto</span>
                <span className="font-display text-[22px] font-bold tabular" aria-live="polite">
                  {change ? formatMoney(change) : '-'}
                </span>
              </p>
            </>
          ) : (
            <Field
              label="Número de operación del posnet"
              hint="Está en el comprobante de la terminal."
              error={submitted && !payment.success ? payment.error.issues[0]?.message : undefined}
            >
              {(props) => (
                <Input
                  {...props}
                  autoComplete="off"
                  value={operation}
                  onChange={(e) => setOperation(e.target.value)}
                />
              )}
            </Field>
          )}
          {held && !sameAsHold ? (
            <Notice tone="warn" title="Cambiaste la selección" className="p-3 text-[13px]">
              Actualizá la reserva antes de cobrar.
            </Notice>
          ) : null}
          {charge.isError ? (
            <Notice tone="bad" title="No pudimos registrar la venta" className="p-3 text-[13px]">
              {charge.error instanceof ApiRequestError ? charge.error.message : 'Probá de nuevo.'}
            </Notice>
          ) : null}
          <Button
            size="lg"
            className="w-full"
            disabled={!held}
            loading={charge.isPending}
            onClick={submitCharge}
          >
            {charge.isPending ? 'Cobrando…' : total ? `Cobrar ${formatMoney(total)}` : 'Cobrar'}
          </Button>
        </aside>
      </div>

      <SaleDialog
        purchase={sold}
        onClose={() => {
          setSold(null);
          reset(true);
          void seats.refetch();
        }}
      />
    </>
  );
}

function Step({
  n,
  title,
  disabled,
  children,
}: {
  n: number;
  title: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`step-${n}`}
      // No opacity: the hint of a locked step says what unlocks it and must stay readable.
      className="flex flex-col gap-4"
    >
      <h2 id={`step-${n}`} className="flex items-center gap-3">
        <span
          aria-hidden
          className={cn(
            'grid size-8 place-items-center rounded-full font-display text-[17px] font-bold',
            disabled ? 'bg-paper-2 text-ink-3' : 'bg-act text-on-act',
          )}
        >
          {n}
        </span>
        <span className={cn('h2', disabled && 'text-ink-3')}>{title}</span>
      </h2>
      {children}
    </section>
  );
}
