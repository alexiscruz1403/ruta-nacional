import {
  DOC_TYPE_LABELS,
  type PurchaseDetail,
  type PurchaseTicket,
  SERVICE_LABELS,
} from '@boleteria/shared';
import { type ReactNode } from 'react';
import { RouteStrip } from '@/components/route-strip/route-strip';
import { StatusTag } from '@/components/ui/status-tag';
import { formatDateTime, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { QrCode } from './qr-code';

/** Stops of the purchase's route and the indexes of its segment, for the strip. */
export function purchaseStrip(purchase: PurchaseDetail) {
  const stops = purchase.trip.stops;
  const from = stops.findIndex((s) => s.stopOrder === purchase.fromOrder);
  const to = stops.findIndex((s) => s.stopOrder === purchase.toOrder);
  return {
    stops: stops.map((s) => ({ key: s.stopId, name: s.name, isTerminal: s.isTerminal })),
    segment: from >= 0 && to >= 0 ? { from, to } : undefined,
  };
}

/**
 * Ticket shaped like a cardboard ticket (docs/DESIGN.md §5.6): the body with the trip and the
 * passenger, and the stub with the QR after a dotted line. A cancelled ticket is dimmed and its
 * stub crossed out.
 */
export function TicketCard({
  purchase,
  ticket,
  actions,
}: {
  purchase: PurchaseDetail;
  ticket: PurchaseTicket;
  actions?: ReactNode;
}) {
  const cancelled = ticket.status === 'CANCELLED';
  const strip = purchaseStrip(purchase);
  const passenger = ticket.passenger;

  return (
    <article
      aria-label={`Boleto ${ticket.code}, asiento ${ticket.seatNumber}`}
      className="flex overflow-hidden rounded-xl border border-rule bg-paper max-sm:flex-col"
    >
      <div className={cn('flex min-w-0 flex-1 flex-col', cancelled && 'opacity-55')}>
        <header className="flex items-center justify-between gap-3 bg-shell px-4 py-2.5 text-on-shell">
          <span className="inline-flex items-center gap-2">
            <span
              aria-hidden
              className="grid size-6 place-items-center rounded-[5px_5px_10px_10px] border-2 border-on-shell font-display text-[11px] font-bold leading-none"
            >
              RN
            </span>
            <span className="font-display text-[17px] font-bold uppercase">Boletería</span>
          </span>
          <span className="font-display text-[17px] font-bold">{purchase.trip.lineCode}</span>
        </header>
        <div className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div className="min-w-0">
              <p className="label-caps">Sube en</p>
              <p className="font-display text-[22px] leading-tight font-bold uppercase">
                {purchase.origin.name}
              </p>
              <p className="text-[13px] text-ink-2">
                {formatDateTime(purchase.segmentDepartureAt)}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="label-caps">Baja en</p>
              <p className="font-display text-[22px] leading-tight font-bold uppercase">
                {purchase.destination.name}
              </p>
              <p className="text-[13px] text-ink-2">
                Llega {formatTime(purchase.segmentArrivalAt)}
              </p>
            </div>
          </div>
          <RouteStrip
            variant="mini"
            label={`Tramo ${purchase.origin.name} a ${purchase.destination.name}`}
            stops={strip.stops}
            segment={strip.segment}
          />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[15px] sm:grid-cols-4">
            <div className="col-span-2 min-w-0">
              <dt className="label-caps">Pasajero</dt>
              <dd className="truncate font-semibold">
                {passenger ? `${passenger.firstName} ${passenger.lastName}` : 'Sin cargar'}
              </dd>
            </div>
            <div>
              <dt className="label-caps">
                {passenger ? DOC_TYPE_LABELS[passenger.docType] : 'Documento'}
              </dt>
              <dd className="tabular">{passenger?.docNumber ?? ''}</dd>
            </div>
            <div>
              <dt className="label-caps">Asiento</dt>
              <dd className="font-display text-[22px] leading-none font-bold tabular">
                {ticket.seatNumber}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="label-caps">Servicio</dt>
              <dd>{SERVICE_LABELS[purchase.trip.service]}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="flex w-full shrink-0 flex-col items-center justify-center gap-2 border-dashed border-rule-2 p-4 sm:w-[208px] sm:border-l-2 max-sm:border-t-2">
        {cancelled ? (
          <>
            <StatusTag tone="bad">Cancelado</StatusTag>
            <p className="text-center text-[13px] text-ink-2 line-through">
              Este boleto ya no es válido
            </p>
          </>
        ) : ticket.qr ? (
          <QrCode value={ticket.qr} size={160} label={`Código QR del boleto ${ticket.code}`} />
        ) : (
          <p className="text-center text-[13px] text-ink-3">
            El QR aparece cuando se acredita el pago.
          </p>
        )}
        <p
          className={cn('font-display text-[17px] font-bold tabular', cancelled && 'line-through')}
        >
          {ticket.code}
        </p>
        {actions ? <div className="flex flex-wrap justify-center gap-2">{actions}</div> : null}
      </div>
    </article>
  );
}
