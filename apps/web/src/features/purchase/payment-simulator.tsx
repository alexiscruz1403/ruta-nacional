'use client';

import { type SimulatedOrder } from '@boleteria/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatMoney } from '@/lib/format';

/**
 * Stand-in for Mercado Pago when the API runs without credentials (development and tests). It
 * settles the order through the same path as the webhook, then returns like Mercado Pago does.
 */
export function PaymentSimulator({ orderId }: { orderId: string }) {
  const router = useRouter();
  const path = `/payments/simulator/${encodeURIComponent(orderId)}`;
  const order = useQuery({
    queryKey: ['simulator', orderId],
    queryFn: () => api<SimulatedOrder>(path),
    retry: false,
  });
  const settle = useMutation({
    mutationFn: (outcome: 'approve' | 'reject') =>
      api<SimulatedOrder>(`${path}/${outcome}`, { method: 'POST' }),
    onSuccess: (result, outcome) =>
      router.push(
        `/compra/${result.purchaseCode}?pago=${outcome === 'approve' ? 'aprobado' : 'rechazado'}`,
      ),
  });

  if (order.isError) {
    const status = order.error instanceof ApiRequestError ? order.error.status : 0;
    return status === 403 || status === 404 ? (
      <EmptyState
        title="Pago de prueba no disponible"
        action={
          <Button asChild variant="line">
            <Link href="/">Ir al inicio</Link>
          </Button>
        }
      >
        Este simulador solo funciona en desarrollo, cuando no hay credenciales de Mercado Pago.
      </EmptyState>
    ) : (
      <ErrorState error={order.error} onRetry={() => void order.refetch()} />
    );
  }

  const data = order.data;
  const open = data?.status === 'created';

  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <FlaskConical aria-hidden className="size-7 text-act" />
        <h1 className="h1">Pago de prueba</h1>
      </header>
      <Notice tone="info" title="Esto no es Mercado Pago">
        No hay credenciales de Mercado Pago configuradas, así que simulamos el pago. No se cobra
        nada.
      </Notice>
      {data ? (
        <section className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5">
          <dl className="flex flex-col gap-2">
            <div className="flex justify-between">
              <dt className="text-ink-3">Compra</dt>
              <dd className="font-semibold tabular">{data.purchaseCode}</dd>
            </div>
            <div className="flex justify-between border-t-2 border-ink pt-2">
              <dt className="font-semibold">Total</dt>
              <dd className="font-display text-[22px] font-bold tabular">
                {formatMoney(data.total)}
              </dd>
            </div>
          </dl>
          {open ? (
            <div className="flex flex-col gap-2">
              <Button
                size="lg"
                needsConnection
                loading={settle.isPending && settle.variables === 'approve'}
                disabled={settle.isPending}
                onClick={() => settle.mutate('approve')}
              >
                Aprobar el pago
              </Button>
              <Button
                variant="line"
                needsConnection
                loading={settle.isPending && settle.variables === 'reject'}
                disabled={settle.isPending}
                onClick={() => settle.mutate('reject')}
              >
                Rechazar el pago
              </Button>
            </div>
          ) : (
            <Button asChild variant="line">
              <Link href={`/compra/${data.purchaseCode}`}>Ver la compra</Link>
            </Button>
          )}
          {settle.isError ? (
            <Notice tone="bad" title="No pudimos registrar el pago">
              {settle.error instanceof ApiRequestError ? settle.error.message : 'Probá de nuevo.'}
            </Notice>
          ) : null}
        </section>
      ) : (
        <div aria-busy="true" aria-label="Cargando el pago" className="skeleton h-40 w-full" />
      )}
    </div>
  );
}
