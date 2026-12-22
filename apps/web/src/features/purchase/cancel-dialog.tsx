'use client';

import {
  type CancelResult,
  type CancellationPolicy,
  type PurchaseDetail,
  cancellationQuote,
} from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Notice } from '@/components/ui/notice';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatDateTime, formatMoney, plural } from '@/lib/format';
import { purchaseKey } from '../checkout/use-purchase';

/**
 * "Cancelar boletos" (docs/DESIGN.md §6.1): a checkbox per ticket with its price and the refund
 * worked out live with the same rule the API applies. Staff can cancel after the deadline
 * (without refund) until the bus leaves; buyers only within the policy.
 */
export function CancelDialog({
  purchase,
  policy,
  staff,
  open,
  onOpenChange,
}: {
  purchase: PurchaseDetail;
  policy: CancellationPolicy;
  staff: boolean;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const queryClient = useQueryClient();
  const baseId = useId();
  const active = purchase.tickets
    .filter((t) => t.status === 'CONFIRMED')
    .sort((a, b) => a.seatNumber - b.seatNumber);
  const [selected, setSelected] = useState<string[]>(() =>
    active.length === 1 ? [active[0]!.code] : [],
  );

  const quote = cancellationQuote({
    boardingAt: purchase.segmentDepartureAt,
    policy,
    prices: active.filter((t) => selected.includes(t.code)).map((t) => t.price),
  });
  const perTicket = cancellationQuote({
    boardingAt: purchase.segmentDepartureAt,
    policy,
    prices: active.map((t) => t.price),
  });
  const allowed = !quote.departed && (staff || quote.withinPolicy);

  const cancel = useMutation({
    mutationFn: () =>
      api<CancelResult>(`/purchases/${encodeURIComponent(purchase.code)}/cancel`, {
        method: 'POST',
        json: { ticketCodes: selected },
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: purchaseKey(purchase.code) });
      await queryClient.invalidateQueries({ queryKey: ['purchases'] });
      const what =
        result.cancelled === 1 ? 'Boleto cancelado' : `${result.cancelled} boletos cancelados`;
      toast(
        Number(result.refund) > 0
          ? `${what}. Reintegro de ${formatMoney(result.refund)}.`
          : `${what}, sin reintegro.`,
      );
      setSelected([]);
      onOpenChange(false);
    },
  });

  const toggle = (code: string, on: boolean) =>
    setSelected((prev) => (on ? [...prev, code] : prev.filter((c) => c !== code)));

  return (
    <ConfirmDialog
      needsConnection
      open={open}
      onOpenChange={(next) => {
        if (!next) cancel.reset();
        onOpenChange(next);
      }}
      title="Cancelar boletos"
      confirmLabel={selected.length > 1 ? `Cancelar ${selected.length} boletos` : 'Cancelar boleto'}
      busyLabel="Cancelando…"
      busy={cancel.isPending}
      confirmDisabled={!allowed || selected.length === 0}
      onConfirm={() => cancel.mutate()}
      error={
        cancel.isError ? (
          <Notice tone="bad" title="No pudimos cancelar">
            {cancel.error instanceof ApiRequestError ? cancel.error.message : 'Probá de nuevo.'}
          </Notice>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        {quote.departed ? (
          <Notice tone="warn" title="El micro ya salió">
            Ya no se pueden cancelar boletos de este viaje.
          </Notice>
        ) : quote.withinPolicy ? (
          <p>
            Hasta el {formatDateTime(quote.deadline)} te devolvemos el {quote.percent} % de cada
            boleto. Los asientos se liberan y no se puede deshacer.
          </p>
        ) : staff ? (
          <Notice tone="warn" title="Fuera del plazo de la política">
            Pasó el {formatDateTime(quote.deadline)}: podés cancelar hasta que salga el micro, pero
            sin reintegro.
          </Notice>
        ) : (
          <Notice tone="warn" title="Ya pasó el plazo para cancelar">
            Se podía cancelar hasta el {formatDateTime(quote.deadline)}. Si no vas a viajar,
            consultá en una ventanilla.
          </Notice>
        )}

        <fieldset className="flex flex-col gap-2" disabled={!allowed}>
          <legend className="label-caps mb-1">Boletos</legend>
          {active.map((t, i) => {
            const id = `${baseId}-${t.code}`;
            return (
              <label
                key={t.code}
                htmlFor={id}
                className="flex items-center gap-3 rounded-md border border-rule px-3 py-2.5 has-[:checked]:border-act has-[:checked]:bg-act-tint"
              >
                <input
                  id={id}
                  type="checkbox"
                  checked={selected.includes(t.code)}
                  onChange={(e) => toggle(t.code, e.target.checked)}
                  className="size-4 shrink-0 accent-[var(--act)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">
                    Asiento {t.seatNumber}
                    {t.passenger ? `, ${t.passenger.firstName} ${t.passenger.lastName}` : ''}
                  </span>
                  <span className="block text-[13px] text-ink-3">
                    {formatMoney(t.price)} · reintegro {formatMoney(perTicket.refunds[i] ?? '0')}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <p className="flex items-baseline justify-between border-t-2 border-ink pt-3 text-ink">
          <span className="font-semibold">
            Reintegro{selected.length ? ` (${plural(selected.length, 'boleto')})` : ''}
          </span>
          <span className="font-display text-[22px] font-bold tabular" aria-live="polite">
            {formatMoney(quote.total)}
          </span>
        </p>
        {Number(quote.total) > 0 && purchase.payment?.provider === 'MERCADO_PAGO' ? (
          <p className="text-[13px] text-ink-3">
            Vuelve al mismo medio de pago de Mercado Pago; puede tardar unos días en verse.
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
