'use client';

import {
  type CheckoutResult,
  DOC_TYPE_LABELS,
  type PublicCompany,
  type PurchaseDetail,
  SERVICE_LABELS,
} from '@boleteria/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { StepsBar } from '@/components/purchase-steps';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ApiRequestError, api } from '@/lib/api-client';
import {
  describeDeparture,
  formatArrivalText,
  formatMoney,
  formatTime,
  plural,
} from '@/lib/format';
import { HoldClock } from './hold-clock';
import { CheckoutGrid } from './checkout-grid';
import { PurchaseAside } from './purchase-aside';
import { PurchaseState } from './purchase-state';
import { searchUrl, seatsUrl, usePurchase, useReleaseHolds } from './use-purchase';

/** Summary and payment step (docs/DESIGN.md §6.1): accept the terms and go to Mercado Pago. */
export function SummaryStep({ code }: { code: string }) {
  const router = useRouter();
  const { query, purchase, onExpire } = usePurchase(code);
  const incomplete = purchase?.tickets.some((t) => !t.passenger) ?? false;

  // The passengers step comes first.
  useEffect(() => {
    if (purchase?.status === 'PENDING_PAYMENT' && incomplete) {
      router.replace(`/checkout/${purchase.code}`);
    }
  }, [purchase, incomplete, router]);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6">
      <StepsBar
        current={4}
        back={purchase ? `/checkout/${purchase.code}` : undefined}
        hrefs={
          purchase
            ? {
                1: searchUrl(purchase),
                2: seatsUrl(purchase, 'kept'),
                3: `/checkout/${purchase.code}`,
              }
            : undefined
        }
      />
      {purchase && purchase.status === 'PENDING_PAYMENT' && !incomplete ? (
        <SummaryView purchase={purchase} onExpire={onExpire} />
      ) : (
        <PurchaseState query={query} />
      )}
    </div>
  );
}

function cancelText(company: PublicCompany | undefined): string {
  if (!company) return 'Podés cancelar desde el enlace del email de la compra.';
  const refund = Number(company.refundPercent);
  return (
    company.cancelPolicy ??
    `Podés cancelar hasta ${plural(company.cancelMinHours, 'hora')} antes de la salida y te devolvemos el ${refund} % de cada boleto. Después de ese plazo no hay reintegro.`
  );
}

function SummaryView({ purchase, onExpire }: { purchase: PurchaseDetail; onExpire(): void }) {
  const termsId = useId();
  const [accepted, setAccepted] = useState(false);
  const [mustAccept, setMustAccept] = useState(false);
  const release = useReleaseHolds(purchase);
  const checkout = useMutation({
    mutationFn: () =>
      api<CheckoutResult>(`/purchases/${encodeURIComponent(purchase.code)}/checkout`, {
        method: 'POST',
      }),
    onSuccess: ({ checkoutUrl }) => window.location.assign(checkoutUrl),
  });

  const company = useQuery({
    queryKey: ['company', 'public'],
    queryFn: () => api<PublicCompany>('/company/public'),
    staleTime: 5 * 60_000,
  });
  if (checkout.data) return <Redirecting url={checkout.data.checkoutUrl} />;

  const tickets = [...purchase.tickets].sort((a, b) => a.seatNumber - b.seatNumber);
  const stops = purchase.trip.stops;
  const from = stops.findIndex((s) => s.stopOrder === purchase.fromOrder);
  const to = stops.findIndex((s) => s.stopOrder === purchase.toOrder);

  return (
    <CheckoutGrid
      clock={<HoldClock expiresAt={purchase.expiresAt} onExpire={onExpire} />}
      aside={
        <PurchaseAside
          title={
            <p className="font-semibold">
              {plural(tickets.length, 'boleto')}, {purchase.origin.name} a{' '}
              {purchase.destination.name}
            </p>
          }
          lines={tickets.map((t) => ({
            label: `Asiento ${t.seatNumber}`,
            value: formatMoney(t.price),
          }))}
          total={purchase.total}
        >
          <label htmlFor={termsId} className="flex items-start gap-2 text-[13px]">
            <input
              id={termsId}
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-[var(--act)]"
            />
            Leí y acepto las condiciones de compra y la política de cancelación.
          </label>
          {mustAccept && !accepted ? (
            <p role="alert" className="text-[13px] text-bad">
              Para pagar, aceptá las condiciones de compra.
            </p>
          ) : null}
          <Button
            size="lg"
            className="w-full"
            needsConnection
            loading={checkout.isPending}
            onClick={() => {
              setMustAccept(true);
              if (accepted) checkout.mutate();
            }}
          >
            {checkout.isPending ? 'Preparando el pago…' : 'Pagar con Mercado Pago'}
          </Button>
          {checkout.isError ? (
            <Notice tone="bad" title="No pudimos iniciar el pago" className="p-3 text-[13px]">
              {checkout.error instanceof ApiRequestError
                ? checkout.error.message
                : 'Probá de nuevo en unos segundos.'}
            </Notice>
          ) : null}
          <Button
            variant="quiet"
            className="w-full"
            needsConnection
            loading={release.isPending}
            onClick={() => release.mutate()}
          >
            Liberar asientos y volver
          </Button>
        </PurchaseAside>
      }
    >
      <header className="flex flex-col gap-1">
        <h1 className="h1">Resumen</h1>
        <p className="text-ink-2">
          {describeDeparture(purchase.trip.lineCode, purchase.segmentDepartureAt)},{' '}
          {SERVICE_LABELS[purchase.trip.service]}
        </p>
      </header>

      <section
        aria-labelledby="trip-title"
        className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5"
      >
        <h2 id="trip-title" className="font-display text-[20px] font-bold uppercase">
          {purchase.origin.name} a {purchase.destination.name}
        </h2>
        <RouteStrip
          label={`Recorrido ${purchase.trip.routeName}: tramo ${purchase.origin.name} a ${purchase.destination.name}`}
          segment={from >= 0 && to >= 0 ? { from, to } : undefined}
          stops={stops.map((s, i) => ({
            key: s.stopId,
            name: s.name,
            detail: formatTime(i === stops.length - 1 ? s.arrivalAt : s.departureAt),
            isTerminal: s.isTerminal,
          }))}
        />
        <p className="text-ink-2">
          Sale {formatTime(purchase.segmentDepartureAt)} de {purchase.origin.name} y llega{' '}
          {formatArrivalText(purchase.segmentDepartureAt, purchase.segmentArrivalAt)} a{' '}
          {purchase.destination.name}.
        </p>
      </section>

      <section aria-labelledby="tickets-title" className="flex flex-col gap-3">
        <h2 id="tickets-title" className="label-caps">
          {plural(tickets.length, 'boleto')}
        </h2>
        {/* Table from 768 px, cards below (docs/DESIGN.md §4.4). */}
        <div className="hidden overflow-hidden rounded-lg border border-rule bg-paper md:block">
          <table className="w-full text-left text-[15px]">
            <thead className="bg-paper-2">
              <tr>
                <th scope="col" className="label-caps px-4 py-2.5">
                  Asiento
                </th>
                <th scope="col" className="label-caps px-4 py-2.5">
                  Pasajero
                </th>
                <th scope="col" className="label-caps px-4 py-2.5">
                  Documento
                </th>
                <th scope="col" className="label-caps px-4 py-2.5 text-right">
                  Precio
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {tickets.map((t) => (
                <tr key={t.code}>
                  <td className="px-4 py-3 font-display text-[20px] font-bold tabular">
                    {t.seatNumber}
                  </td>
                  <td className="px-4 py-3">
                    {t.passenger?.firstName} {t.passenger?.lastName}
                  </td>
                  <td className="px-4 py-3 text-ink-2">
                    {t.passenger
                      ? `${DOC_TYPE_LABELS[t.passenger.docType]} ${t.passenger.docNumber}`
                      : ''}
                  </td>
                  <td className="px-4 py-3 text-right tabular">{formatMoney(t.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-col gap-2 md:hidden">
          {tickets.map((t) => (
            <li
              key={t.code}
              className="flex items-center gap-4 rounded-lg border border-rule bg-paper px-4 py-3"
            >
              <span className="font-display text-[26px] font-bold tabular">
                <span className="sr-only">Asiento </span>
                {t.seatNumber}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">
                  {t.passenger?.firstName} {t.passenger?.lastName}
                </span>
                <span className="block text-[13px] text-ink-3">
                  {t.passenger
                    ? `${DOC_TYPE_LABELS[t.passenger.docType]} ${t.passenger.docNumber}`
                    : ''}
                </span>
              </span>
              <span className="tabular">{formatMoney(t.price)}</span>
            </li>
          ))}
        </ul>
        <p className="text-[13px] text-ink-3">
          Los boletos llegan a <strong className="text-ink-2">{purchase.buyerEmail}</strong>.{' '}
          <Link href={`/checkout/${purchase.code}`} className="font-semibold text-act underline">
            Editar pasajeros
          </Link>
        </p>
      </section>

      <Notice tone="info" title="Política de cancelación">
        {cancelText(company.data)}
      </Notice>
    </CheckoutGrid>
  );
}

/** "Te llevamos a Mercado Pago": spinner and a fallback link (docs/DESIGN.md §6.1). */
function Redirecting({ url }: { url: string }) {
  return (
    <div
      role="status"
      className="mx-auto flex max-w-[480px] flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <LoaderCircle aria-hidden className="size-10 animate-spin text-act" />
      <h1 className="h1">Te llevamos a Mercado Pago</h1>
      <p className="text-ink-2">
        Tus asientos siguen reservados mientras pagás. Si en unos segundos no pasa nada, usá el
        botón.
      </p>
      <Button asChild variant="line">
        <a href={url}>Ir a Mercado Pago</a>
      </Button>
    </div>
  );
}
