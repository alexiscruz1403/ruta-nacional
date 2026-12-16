'use client';

import { TICKET_STATUS_LABELS, type TicketVerification } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { TicketStatusTag } from './status-tags';

/**
 * `/verificar/[payload]`: what anyone scanning the QR with a phone camera sees. Only the
 * passenger's initials, the trip, the segment, the seat and the state (docs/DESIGN.md §6.1).
 */
export function VerifyTicket({ payload }: { payload: string }) {
  const query = useQuery({
    queryKey: ['verify', payload],
    queryFn: () => api<TicketVerification>(`/public/tickets/verify/${encodeURIComponent(payload)}`),
    retry: false,
  });

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-6 px-4 py-8">
      <h1 className="h1">Verificar boleto</h1>
      {query.data ? (
        <Result ticket={query.data} />
      ) : query.isError ? (
        query.error instanceof ApiRequestError && query.error.status < 500 ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-lg border-l-4 border-bad bg-bad-t p-6 text-center"
          >
            <CircleAlert aria-hidden className="size-8 text-bad" />
            <p className="h2">QR no válido</p>
            <p className="text-ink-2">
              Este código no corresponde a un boleto de la empresa o fue modificado.
            </p>
          </div>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )
      ) : (
        <div aria-busy="true" aria-label="Verificando" className="flex flex-col gap-3">
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-5 w-2/3" />
        </div>
      )}
      <EmptyState
        title="¿Querés viajar?"
        action={
          <Button asChild variant="line">
            <Link href="/">Buscar un viaje</Link>
          </Button>
        }
      >
        Comprá tus pasajes online, sin necesidad de crear una cuenta.
      </EmptyState>
    </div>
  );
}

function Result({ ticket }: { ticket: TicketVerification }) {
  const valid = ticket.status === 'CONFIRMED';
  return (
    <section
      aria-label={`Boleto ${ticket.code}: ${TICKET_STATUS_LABELS[ticket.status]}`}
      className={cn(
        'flex flex-col gap-4 rounded-lg border-l-4 bg-paper p-5',
        valid ? 'border-ok' : 'border-bad',
      )}
    >
      <div className="flex items-center gap-3">
        {valid ? (
          <CircleCheck aria-hidden className="size-8 text-ok" />
        ) : (
          <CircleAlert aria-hidden className="size-8 text-bad" />
        )}
        <div>
          <p className="h2">{valid ? 'Boleto válido' : 'Boleto no válido'}</p>
          <TicketStatusTag status={ticket.status} />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="label-caps">Pasajero</dt>
          <dd className="font-semibold">{ticket.initials}</dd>
        </div>
        <div>
          <dt className="label-caps">Asiento</dt>
          <dd className="font-display text-[28px] leading-none font-bold tabular">
            {ticket.seatNumber}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="label-caps">Tramo</dt>
          <dd>
            {ticket.lineCode}: {ticket.origin.name} a {ticket.destination.name}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="label-caps">Sale</dt>
          <dd>{formatDateTime(ticket.segmentDepartureAt)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="label-caps">Código</dt>
          <dd className="tabular">{ticket.code}</dd>
        </div>
      </dl>
    </section>
  );
}
