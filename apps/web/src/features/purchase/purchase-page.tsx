'use client';

import { type PurchaseDetail } from '@boleteria/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Mail } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/notice';
import { RefreshButton } from '@/components/ui/refresh-button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatTime } from '@/lib/format';
import { useOnline } from '@/lib/offline/online';
import { useSavedPurchase } from '@/lib/offline/saved-ticket';
import { clearActiveHold } from '../checkout/active-hold';
import { purchaseKey, searchUrl, seatsUrl } from '../checkout/use-purchase';
import { PurchaseDetailView } from './purchase-detail-view';
import { PurchaseSkeleton } from './purchase-skeleton';
import { PurchaseStatusTag } from './status-tags';
import { useLinkAccess } from './use-link-access';

/** Polling of the payment after Mercado Pago sends the buyer back (docs/DESIGN.md §6.1). */
const POLL_MS = 4_000;
const POLL_FOR_MS = 2 * 60_000;

const PAID_STATES = new Set(['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED', 'CANCELLED']);

/**
 * `/compra/[code]`: the return from Mercado Pago and the purchase opened from the email link.
 * With `?t=` the signed link is exchanged for the purchase cookie and removed from the URL.
 */
export function PurchasePage({ code }: { code: string }) {
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const { user, status: session } = useAuth();
  const link = useLinkAccess(code);
  const returned = params.get('pago');
  const fromEmail = link.fromEmail;
  const [startedAt] = useState(() => Date.now());
  const [pollingOver, setPollingOver] = useState(false);
  // Seen waiting for the payment in this visit: the approval is news ("¡Listo!").
  const [sawPending, setSawPending] = useState(false);

  const query = useQuery({
    queryKey: purchaseKey(code),
    // While the payment is not confirmed, ask Mercado Pago through the API (payment-sync).
    queryFn: ({ client }) => {
      const prev = client.getQueryData<PurchaseDetail>(purchaseKey(code));
      const sync = returned || prev?.status === 'PENDING_PAYMENT' || prev?.status === 'EXPIRED';
      return sync
        ? api<PurchaseDetail>(`/purchases/${encodeURIComponent(code)}/payment-sync`, {
            method: 'POST',
          })
        : api<PurchaseDetail>(`/purchases/${encodeURIComponent(code)}`);
    },
    // After the session is back: the owner's purchase is not public, and asking without it is a 404.
    enabled: link.ready && session !== 'loading',
    staleTime: 0,
    refetchInterval: (q) => {
      const p = q.state.data;
      if (!p || pollingOver || PAID_STATES.has(p.status)) return false;
      if (p.payment?.state === 'REJECTED') return false;
      // Without a payment attempt (an expired hold reached by hand) there is nothing to wait for.
      if (!returned && !p.payment) return false;
      return POLL_MS;
    },
  });
  // Without signal, the copy of a paid purchase; one waiting for its payment says nothing.
  const online = useOnline();
  const settled = query.data && PAID_STATES.has(query.data.status) ? query.data : undefined;
  const { saved } = useSavedPurchase(code, settled);
  const purchase = query.data ?? (online ? undefined : saved?.purchase);

  if (purchase?.status === 'PENDING_PAYMENT' && !sawPending) setSawPending(true);
  useEffect(() => {
    if (purchase && PAID_STATES.has(purchase.status)) clearActiveHold(purchase.code);
  }, [purchase]);

  useEffect(() => {
    const t = setTimeout(() => setPollingOver(true), POLL_FOR_MS - (Date.now() - startedAt));
    return () => clearTimeout(t);
  }, [startedAt]);

  if (link.error) {
    return (
      <Shell>
        <EmptyState
          title="El enlace no es válido"
          action={
            <Button asChild variant="line">
              <Link href="/">Buscar un viaje</Link>
            </Button>
          }
        >
          {link.error instanceof ApiRequestError
            ? link.error.message
            : 'No pudimos abrir la compra. Probá de nuevo con el enlace de tu email.'}
        </EmptyState>
      </Shell>
    );
  }

  if (!purchase) {
    if (query.isError) {
      const status = query.error instanceof ApiRequestError ? query.error.status : 0;
      return (
        <Shell>
          {status === 404 || status === 403 ? (
            <EmptyState
              title="No encontramos la compra"
              action={
                <Button asChild variant="line">
                  <Link href="/cuenta">Ver mis compras</Link>
                </Button>
              }
            >
              Abrila con el enlace del email que te mandamos, o ingresá con la cuenta del email que
              usaste al comprar.
            </EmptyState>
          ) : (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          )}
        </Shell>
      );
    }
    // Back from Mercado Pago the first request already asks for the payment.
    return returned && online ? <Confirming title="Confirmando tu pago…" /> : <PurchaseSkeleton />;
  }

  const pending = purchase.status === 'PENDING_PAYMENT';
  const rejected = pending && purchase.payment?.state === 'REJECTED';
  const waiting =
    !rejected &&
    !pollingOver &&
    (pending || purchase.status === 'EXPIRED') &&
    (Boolean(returned) || Boolean(purchase.payment));

  if (waiting) return <Confirming title="Confirmando tu pago…" />;

  if (rejected) {
    return (
      <Shell>
        <Notice tone="bad" title="El pago fue rechazado">
          No te cobramos nada. Tus asientos siguen reservados hasta las{' '}
          {formatTime(purchase.expiresAt)}: podés probar con otro medio de pago.
        </Notice>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`/checkout/${purchase.code}/resumen`}>Reintentar el pago</Link>
          </Button>
          <Button asChild variant="line">
            <Link href={seatsUrl(purchase, 'kept')}>Cambiar asientos</Link>
          </Button>
        </div>
      </Shell>
    );
  }

  if (pending) {
    return (
      <Shell>
        <Notice tone="warn" title="Tu pago está pendiente">
          Mercado Pago todavía no nos confirmó el pago. Tus asientos siguen reservados hasta las{' '}
          {formatTime(purchase.expiresAt)}. Si se acredita, te mandamos los boletos a{' '}
          {purchase.buyerEmail}.
        </Notice>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="line"
            needsConnection
            loading={query.isFetching}
            onClick={() => {
              setPollingOver(false);
              void queryClient.invalidateQueries({ queryKey: purchaseKey(code) });
            }}
          >
            {query.isFetching ? 'Consultando…' : 'Volver a consultar'}
          </Button>
          <Button asChild variant="quiet">
            <Link href={`/checkout/${purchase.code}/resumen`}>Ir al resumen y pago</Link>
          </Button>
        </div>
      </Shell>
    );
  }

  if (purchase.status === 'EXPIRED') {
    return (
      <Shell>
        <EmptyState
          title="La reserva venció"
          action={
            <Button asChild>
              <Link href={searchUrl(purchase)}>Volver a buscar</Link>
            </Button>
          }
        >
          No se acreditó ningún pago antes de que terminara el tiempo de la reserva, así que no te
          cobramos nada. Si Mercado Pago acredita un pago tarde, te mandamos los boletos o te lo
          devolvemos.
        </EmptyState>
      </Shell>
    );
  }

  const justPaid = purchase.status === 'PAID' && (returned === 'aprobado' || sawPending);

  return (
    <Shell>
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="h1">{justPaid ? '¡Listo, ya tenés tus boletos!' : 'Tu compra'}</h1>
          <PurchaseStatusTag status={purchase.status} />
          <div className="ml-auto">
            <RefreshButton keys={[purchaseKey(code)]} />
          </div>
        </div>
        <p className="text-ink-2">
          Compra <span className="font-semibold tabular text-ink">{purchase.code}</span>
          {purchase.buyerEmail ? (
            <>
              . Los boletos llegaron a <strong className="text-ink">{purchase.buyerEmail}</strong>
            </>
          ) : null}
          .
        </p>
      </header>
      <PurchaseDetailView
        purchase={purchase}
        boardingHref={(t) => `/compra/${purchase.code}/boletos/${t}`}
        notice={
          <>
            {justPaid ? (
              <Notice tone="ok" title="Pago acreditado">
                <span className="inline-flex items-center gap-1.5">
                  <Mail aria-hidden className="size-4" />
                  Te mandamos los boletos en PDF por email. También los podés abrir desde acá.
                </span>
              </Notice>
            ) : null}
            {fromEmail && !user ? (
              <Notice tone="info" title="Estás viendo esta compra desde el enlace de tu email">
                Si creás una cuenta con {purchase.buyerEmail ?? 'ese email'} y lo confirmás, vas a
                ver todas tus compras en Mis compras.{' '}
                <Link href="/registro" className="font-semibold text-act underline">
                  Crear cuenta
                </Link>
              </Notice>
            ) : !fromEmail && !user && justPaid ? (
              <Notice tone="info" title="Guardá tus compras">
                Creá una cuenta con {purchase.buyerEmail} para ver esta compra y las próximas en Mis
                compras.{' '}
                <Link href="/registro" className="font-semibold text-act underline">
                  Crear cuenta
                </Link>
              </Notice>
            ) : null}
          </>
        }
      />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-6 sm:px-6">
      {children}
    </div>
  );
}

/** Full page spinner: allowed only for the redirect and the payment polling (DESIGN §8). */
function Confirming({ title }: { title: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mx-auto flex max-w-[480px] flex-col items-center gap-4 px-6 py-16 text-center"
    >
      <LoaderCircle aria-hidden className="size-10 animate-spin text-act" />
      <h1 className="h1">{title}</h1>
      <p className="text-ink-2">Esto tarda unos segundos. No cierres esta página.</p>
    </div>
  );
}
