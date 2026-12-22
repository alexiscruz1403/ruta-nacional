'use client';

import { type PurchaseDetail, fromCents, refundSchema, toCents } from '@boleteria/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, InputAddon, Textarea } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';
import { purchaseKey } from '../checkout/use-purchase';

/** What can still be given back: the accepted payment minus the refunds already made. */
export function refundableOf(purchase: PurchaseDetail): string {
  if (purchase.payment?.state !== 'ACCEPTED') return '0';
  const left = toCents(purchase.payment.amount) - toCents(purchase.refundedTotal);
  return fromCents(Math.max(0, left));
}

/** Manual refund by an admin (SPEC §5.4): an amount up to what is left and the reason. */
export function RefundDialog({
  purchase,
  open,
  onOpenChange,
}: {
  purchase: PurchaseDetail;
  open: boolean;
  onOpenChange(open: boolean): void;
}) {
  const queryClient = useQueryClient();
  const max = refundableOf(purchase);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const parsed = refundSchema.safeParse({ amount, reason });
  const issues = parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
  const overMax =
    parsed.success && toCents(parsed.data.amount) > toCents(max)
      ? `Podés reintegrar hasta ${formatMoney(max)}.`
      : undefined;
  const amountError = issues.amount ?? overMax;

  const refund = useMutation({
    mutationFn: () =>
      api<PurchaseDetail>(`/purchases/${encodeURIComponent(purchase.code)}/refund`, {
        method: 'POST',
        json: parsed.data,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: purchaseKey(purchase.code) });
      await queryClient.invalidateQueries({ queryKey: ['purchases'] });
      toast(`Reintegro registrado: ${formatMoney(parsed.data!.amount)}`);
      setAmount('');
      setReason('');
      setSubmitted(false);
      onOpenChange(false);
    },
  });

  return (
    <ConfirmDialog
      needsConnection
      open={open}
      onOpenChange={(next) => {
        if (!next) refund.reset();
        onOpenChange(next);
      }}
      title={`Reintegrar ${purchase.code}`}
      confirmLabel="Reintegrar"
      busyLabel="Reintegrando…"
      variant="act"
      busy={refund.isPending}
      onConfirm={() => {
        setSubmitted(true);
        if (parsed.success && !overMax) refund.mutate();
      }}
      error={
        refund.isError ? (
          <Notice tone="bad" title="No pudimos reintegrar">
            {refund.error instanceof ApiRequestError ? refund.error.message : 'Probá de nuevo.'}
          </Notice>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        <p>
          Podés reintegrar hasta <strong className="text-ink">{formatMoney(max)}</strong>.{' '}
          {purchase.payment?.provider === 'MERCADO_PAGO'
            ? 'Se devuelve por Mercado Pago al medio con el que pagó.'
            : 'Se registra como devuelto en la sucursal: entregá el dinero al pasajero.'}{' '}
          No se puede deshacer.
        </p>
        <Field
          label="Monto"
          error={submitted ? amountError : undefined}
          hint="Con hasta dos decimales."
        >
          {(props) => (
            <InputAddon
              {...props}
              addon="ARS"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          )}
        </Field>
        <Field label="Motivo" error={submitted ? issues.reason : undefined}>
          {(props) => (
            <Textarea
              {...props}
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
        </Field>
      </div>
    </ConfirmDialog>
  );
}
