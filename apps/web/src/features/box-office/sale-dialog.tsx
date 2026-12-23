'use client';

import {
  APP_NAME,
  DOC_TYPE_LABELS,
  PAYMENT_PROVIDER_LABELS,
  type PurchaseDetail,
  SERVICE_LABELS,
} from '@boleteria/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { CircleCheck, Printer } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { QrCode } from '@/features/purchase/qr-code';
import { formatDateTime, formatMoney, formatTime } from '@/lib/format';

/**
 * "Venta registrada" (docs/DESIGN.md §6.2): the sale and a printable ticket per seat, in a
 * monospaced face with the QR. Only `.print-area` is printed.
 */
export function SaleDialog({
  purchase,
  onClose,
}: {
  purchase: PurchaseDetail | null;
  onClose(): void;
}) {
  const tickets = (purchase?.tickets ?? [])
    .filter((t) => t.status === 'CONFIRMED')
    .sort((a, b) => a.seatNumber - b.seatNumber);
  const payment = purchase?.payment;

  return (
    <Dialog.Root open={Boolean(purchase)} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--scrim)] fade-in print:hidden" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-lg bg-paper p-6 shadow-pop fade-in print:static print:max-h-none print:translate-none print:shadow-none">
          {purchase ? (
            <>
              <div className="flex items-center gap-3 print:hidden">
                <CircleCheck aria-hidden className="size-7 text-ok" />
                <Dialog.Title className="h2">Venta registrada</Dialog.Title>
              </div>
              <Dialog.Description className="text-ink-2 print:hidden">
                {purchase.code}: {formatMoney(purchase.total)}
                {payment ? ` en ${PAYMENT_PROVIDER_LABELS[payment.provider].toLowerCase()}` : ''}
                {payment?.change && Number(payment.change) > 0
                  ? `. Vuelto: ${formatMoney(payment.change)}`
                  : ''}
                .{purchase.buyerEmail ? ` Los boletos se enviaron a ${purchase.buyerEmail}.` : ''}
              </Dialog.Description>

              <div className="print-area flex flex-col gap-3">
                {tickets.map((t) => (
                  <div
                    key={t.code}
                    className="flex break-inside-avoid gap-4 rounded-md border border-dashed border-rule-2 p-4 font-mono text-[13px] leading-snug"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">
                        {APP_NAME.toUpperCase()} · {purchase.trip.lineCode}
                      </p>
                      <p>
                        {purchase.origin.name} &gt; {purchase.destination.name}
                      </p>
                      <p>SALE {formatDateTime(purchase.segmentDepartureAt)}</p>
                      <p>LLEGA {formatTime(purchase.segmentArrivalAt)}</p>
                      <p>{SERVICE_LABELS[purchase.trip.service].toUpperCase()}</p>
                      <p className="mt-2 font-bold">ASIENTO {t.seatNumber}</p>
                      {t.passenger ? (
                        <p>
                          {t.passenger.lastName.toUpperCase()}, {t.passenger.firstName}
                          <br />
                          {DOC_TYPE_LABELS[t.passenger.docType]} {t.passenger.docNumber}
                        </p>
                      ) : null}
                      <p className="mt-2">
                        {t.code} · {formatMoney(t.price)}
                      </p>
                    </div>
                    {t.qr ? (
                      <QrCode value={t.qr} size={112} label={`Código QR del boleto ${t.code}`} />
                    ) : null}
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap justify-end gap-2 print:hidden">
                <Button asChild variant="quiet">
                  <Link href={`/admin/compras/${purchase.code}`}>Ver la compra</Link>
                </Button>
                <Button variant="line" onClick={() => window.print()}>
                  <Printer aria-hidden />
                  Imprimir
                </Button>
                <Button onClick={onClose}>Nueva venta</Button>
              </div>
            </>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
