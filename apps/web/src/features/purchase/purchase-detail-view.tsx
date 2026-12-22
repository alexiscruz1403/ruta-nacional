'use client';

import {
  PAYMENT_PROVIDER_LABELS,
  type PurchaseDetail,
  REFUND_STATUS_LABELS,
  SALE_CHANNEL_LABELS,
  SERVICE_LABELS,
} from '@boleteria/shared';
import { useMutation } from '@tanstack/react-query';
import { FileDown, Mail, QrCode as QrIcon, RotateCcw, XCircle } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { ApiRequestError, api } from '@/lib/api-client';
import { describeDeparture, formatDateTime, formatMoney, plural } from '@/lib/format';
import { CancelDialog } from './cancel-dialog';
import { openTicketPdf } from './pdf';
import { RefundDialog, refundableOf } from './refund-dialog';
import { PaymentStateTag } from './status-tags';
import { TicketCard } from './ticket-card';

interface PurchaseDetailViewProps {
  purchase: PurchaseDetail;
  /** Where each ticket opens full screen to board. */
  boardingHref(ticketCode: string): string;
  /** Back office: cancel after the policy's deadline (no refund) and see who sold it. */
  staff?: boolean;
  /** Admins give money back by hand. */
  canRefund?: boolean;
  /** Extra notice on top (e.g. opened from the email). */
  notice?: ReactNode;
}

/**
 * Detail of a purchase, shared by the return page, Mis compras and the back office
 * (docs/DESIGN.md §6.1, §6.2): tickets, payment, refunds and the actions that apply.
 */
export function PurchaseDetailView({
  purchase,
  boardingHref,
  staff = false,
  canRefund = false,
  notice,
}: PurchaseDetailViewProps) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const tickets = [...purchase.tickets].sort((a, b) => a.seatNumber - b.seatNumber);
  const confirmed = tickets.filter((t) => t.status === 'CONFIRMED');
  const refundable = refundableOf(purchase);

  const resend = useMutation({
    mutationFn: () =>
      api<{ to: string }>(`/purchases/${encodeURIComponent(purchase.code)}/resend`, {
        method: 'POST',
      }),
    onSuccess: ({ to }) => toast(`Boletos reenviados a ${to}`),
    onError: (error) =>
      toast.error(
        error instanceof ApiRequestError ? error.message : 'No pudimos reenviar. Probá de nuevo.',
      ),
  });

  return (
    <div className="flex flex-col gap-6">
      {notice}
      <section aria-labelledby="trip-of-purchase" className="flex flex-col gap-1">
        <h2 id="trip-of-purchase" className="h2">
          {purchase.origin.name} a {purchase.destination.name}
        </h2>
        <p className="text-ink-2">
          {describeDeparture(purchase.trip.lineCode, purchase.segmentDepartureAt)},{' '}
          {SERVICE_LABELS[purchase.trip.service]}
          {purchase.trip.internalNumber ? `, interno ${purchase.trip.internalNumber}` : ''}
        </p>
      </section>

      {confirmed.length > 0 || purchase.cancellation || (canRefund && Number(refundable) > 0) ? (
        <div className="flex flex-wrap gap-2">
          {confirmed.length > 0 && purchase.buyerEmail ? (
            <Button
              variant="line"
              needsConnection
              loading={resend.isPending}
              onClick={() => resend.mutate()}
            >
              <Mail aria-hidden />
              {resend.isPending ? 'Reenviando…' : 'Reenviar boletos'}
            </Button>
          ) : null}
          {purchase.cancellation && confirmed.length > 0 ? (
            <Button variant="danger-line" onClick={() => setCancelOpen(true)}>
              <XCircle aria-hidden />
              {confirmed.length === 1 ? 'Cancelar el boleto' : 'Cancelar boletos'}
            </Button>
          ) : null}
          {canRefund && Number(refundable) > 0 ? (
            <Button variant="line" onClick={() => setRefundOpen(true)}>
              <RotateCcw aria-hidden />
              Reintegrar
            </Button>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby="tickets-of-purchase" className="flex flex-col gap-3">
        <h2 id="tickets-of-purchase" className="label-caps">
          {plural(tickets.length, 'boleto')}
        </h2>
        {tickets.map((t) => (
          <TicketCard
            key={t.code}
            purchase={purchase}
            ticket={t}
            actions={
              t.status === 'CONFIRMED' ? (
                <>
                  <Button asChild variant="line" size="sm">
                    <Link href={boardingHref(t.code)}>
                      <QrIcon aria-hidden />
                      Embarcar
                    </Link>
                  </Button>
                  <Button
                    needsConnection
                    variant="quiet"
                    size="sm"
                    onClick={() => void openTicketPdf(purchase.code, t.code)}
                  >
                    <FileDown aria-hidden />
                    PDF
                  </Button>
                </>
              ) : null
            }
          />
        ))}
        {tickets.some((t) => t.refundAmount && Number(t.refundAmount) > 0) ? (
          <ul className="text-[13px] text-ink-3">
            {tickets
              .filter((t) => t.status === 'CANCELLED' && t.cancelledAt)
              .map((t) => (
                <li key={t.code}>
                  Asiento {t.seatNumber}: cancelado el {formatDateTime(t.cancelledAt!)}, reintegro{' '}
                  {formatMoney(t.refundAmount ?? '0')}.
                </li>
              ))}
          </ul>
        ) : null}
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section
          aria-labelledby="payment-of-purchase"
          className="flex min-w-0 flex-col gap-3 rounded-lg border border-rule bg-paper p-4"
        >
          <h2 id="payment-of-purchase" className="label-caps">
            Pago
          </h2>
          {purchase.payment ? (
            <dl className="flex flex-col gap-2 text-[15px]">
              <Row label="Medio">{PAYMENT_PROVIDER_LABELS[purchase.payment.provider]}</Row>
              <Row label="Estado">
                <PaymentStateTag state={purchase.payment.state} />
              </Row>
              {purchase.payment.operationNumber ? (
                <Row label="Operación">
                  <span className="tabular">{purchase.payment.operationNumber}</span>
                </Row>
              ) : null}
              <Row label="Monto">
                <span className="tabular">{formatMoney(purchase.payment.amount)}</span>
              </Row>
              {purchase.payment.amountReceived ? (
                <Row label="Recibido">
                  <span className="tabular">
                    {formatMoney(purchase.payment.amountReceived)}, vuelto{' '}
                    {formatMoney(purchase.payment.change ?? '0')}
                  </span>
                </Row>
              ) : null}
              {purchase.paidAt ? <Row label="Fecha">{formatDateTime(purchase.paidAt)}</Row> : null}
            </dl>
          ) : (
            <p className="text-ink-2">Todavía no hay un pago para esta compra.</p>
          )}
          {staff ? (
            <p className="text-[13px] text-ink-3 [overflow-wrap:anywhere]">
              {SALE_CHANNEL_LABELS[purchase.channel]}
              {purchase.branchName ? `, ${purchase.branchName}` : ''}. Comprador:{' '}
              {purchase.buyerEmail ?? 'sin email'}.
            </p>
          ) : null}
        </section>

        <section
          aria-labelledby="refunds-of-purchase"
          className="flex min-w-0 flex-col gap-3 rounded-lg border border-rule bg-paper p-4"
        >
          <h2 id="refunds-of-purchase" className="label-caps">
            Reintegros
          </h2>
          {purchase.refunds.length ? (
            <ul className="flex flex-col gap-2 text-[15px]">
              {purchase.refunds.map((r, i) => (
                <li key={i} className="flex flex-col border-b border-rule pb-2 last:border-0">
                  <span className="flex justify-between gap-3">
                    <span className="font-semibold tabular">{formatMoney(r.amount)}</span>
                    <span className="text-[13px] text-ink-2">{REFUND_STATUS_LABELS[r.status]}</span>
                  </span>
                  <span className="text-[13px] text-ink-3 [overflow-wrap:anywhere]">
                    {formatDateTime(r.createdAt)}, {r.reason}
                    {staff && r.automatic ? ' (proceso automático)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">Sin reintegros.</p>
          )}
          {Number(purchase.refundedTotal) > 0 ? (
            <p className="flex justify-between border-t-2 border-ink pt-2 font-semibold">
              <span>Total reintegrado</span>
              <span className="tabular">{formatMoney(purchase.refundedTotal)}</span>
            </p>
          ) : null}
        </section>
      </div>

      {purchase.cancellation && !staff ? (
        <Notice tone="info" title="Política de cancelación">
          Podés cancelar hasta {plural(purchase.cancellation.cancelMinHours, 'hora')} antes de la
          salida y te devolvemos el {Number(purchase.cancellation.refundPercent)} % de cada boleto.
        </Notice>
      ) : null}

      {purchase.cancellation ? (
        <CancelDialog
          purchase={purchase}
          policy={purchase.cancellation}
          staff={staff}
          open={cancelOpen}
          onOpenChange={setCancelOpen}
        />
      ) : null}
      {canRefund ? (
        <RefundDialog purchase={purchase} open={refundOpen} onOpenChange={setRefundOpen} />
      ) : null}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="shrink-0 text-ink-3">{label}</dt>
      <dd className="min-w-0 text-right [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
