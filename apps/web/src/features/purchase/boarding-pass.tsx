'use client';

import { type PurchaseDetail, SERVICE_LABELS } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Sun } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatDateTime, formatTime } from '@/lib/format';
import { purchaseKey } from '../checkout/use-purchase';
import { QrCode } from './qr-code';
import { useLinkAccess } from './use-link-access';

/**
 * Full screen ticket to board (docs/DESIGN.md §5.6): QR of 240 px, the seat in large type and
 * arrows to go through the purchase's tickets.
 */
export function BoardingPass({ code, ticketCode }: { code: string; ticketCode: string }) {
  const { user } = useAuth();
  const link = useLinkAccess(code);
  const query = useQuery({
    queryKey: purchaseKey(code),
    queryFn: () => api<PurchaseDetail>(`/purchases/${encodeURIComponent(code)}`),
    enabled: link.ready,
  });
  const purchase = query.data;
  const back = purchase?.ownedByAccount && user ? `/cuenta/compras/${code}` : `/compra/${code}`;

  if (!purchase) {
    if (query.isError || link.error) {
      const error = link.error ?? query.error;
      const status = error instanceof ApiRequestError ? error.status : 0;
      return status === 404 || status === 403 ? (
        <EmptyState
          title="No encontramos el boleto"
          action={
            <Button asChild variant="line">
              <Link href="/cuenta">Ver mis compras</Link>
            </Button>
          }
        >
          Abrilo con el enlace del email de la compra, o ingresá con la cuenta del email que usaste
          al comprar.
        </EmptyState>
      ) : (
        <ErrorState error={error} onRetry={() => void query.refetch()} />
      );
    }
    return (
      <div
        aria-busy="true"
        aria-label="Cargando el boleto"
        className="mx-auto w-full max-w-[420px] p-6"
      >
        <div className="skeleton mx-auto size-[240px]" />
      </div>
    );
  }

  const tickets = purchase.tickets
    .filter((t) => t.status === 'CONFIRMED')
    .sort((a, b) => a.seatNumber - b.seatNumber);
  const index = tickets.findIndex((t) => t.code === ticketCode);
  const ticket = tickets[index];

  if (!ticket || !ticket.qr) {
    return (
      <EmptyState
        title="Este boleto no está vigente"
        action={
          <Button asChild variant="line">
            <Link href={back}>Ver la compra</Link>
          </Button>
        }
      >
        Puede que se haya cancelado o que el pago todavía no se haya acreditado.
      </EmptyState>
    );
  }

  const prev = tickets[index - 1];
  const next = tickets[index + 1];

  return (
    <div className="mx-auto flex w-full max-w-[420px] flex-col items-center gap-5 px-4 py-6 text-center">
      <Link href={back} className="self-start font-semibold text-act underline">
        Volver a la compra
      </Link>
      <div className="flex w-full flex-col items-center gap-4 rounded-xl border border-rule bg-paper p-5">
        <p className="font-display text-[20px] font-bold uppercase">
          {purchase.origin.name} a {purchase.destination.name}
        </p>
        <p className="text-ink-2">
          {purchase.trip.lineCode}, {formatDateTime(purchase.segmentDepartureAt)}. Llega{' '}
          {formatTime(purchase.segmentArrivalAt)}. {SERVICE_LABELS[purchase.trip.service]}.
        </p>
        <QrCode value={ticket.qr} size={240} label={`Código QR del boleto ${ticket.code}`} />
        <p className="font-display text-[17px] font-bold tabular">{ticket.code}</p>
        <div className="grid w-full grid-cols-2 gap-3 border-t border-rule pt-4">
          <div>
            <p className="label-caps">Asiento</p>
            <p className="font-display text-[56px] leading-none font-bold tabular">
              {ticket.seatNumber}
            </p>
          </div>
          <div className="flex flex-col justify-center">
            <p className="label-caps">Pasajero</p>
            <p className="font-semibold">
              {ticket.passenger ? `${ticket.passenger.firstName} ${ticket.passenger.lastName}` : ''}
            </p>
            {purchase.trip.internalNumber ? (
              <p className="text-[13px] text-ink-3">Interno {purchase.trip.internalNumber}</p>
            ) : null}
          </div>
        </div>
      </div>
      <p className="inline-flex items-center gap-2 text-ink-2">
        <Sun aria-hidden className="size-[18px]" />
        Subí el brillo de la pantalla para que lean el QR.
      </p>
      {tickets.length > 1 ? (
        <nav aria-label="Otros boletos de la compra" className="flex w-full justify-between gap-2">
          {prev ? (
            <Button asChild variant="line">
              <Link href={`/compra/${code}/boletos/${prev.code}`}>
                <ChevronLeft aria-hidden />
                Asiento {prev.seatNumber}
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="self-center text-[13px] text-ink-3 tabular">
            {index + 1} de {tickets.length}
          </span>
          {next ? (
            <Button asChild variant="line">
              <Link href={`/compra/${code}/boletos/${next.code}`}>
                Asiento {next.seatNumber}
                <ChevronRight aria-hidden />
              </Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
