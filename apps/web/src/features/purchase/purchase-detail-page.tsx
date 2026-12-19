'use client';

import { type PurchaseDetail } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { ApiRequestError, api } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { purchaseKey } from '../checkout/use-purchase';
import { PurchaseDetailView } from './purchase-detail-view';
import { PurchaseStatusTag } from './status-tags';

/** Loads a purchase and shows its detail: Mis compras and the back office. */
export function PurchaseDetailPage({
  code,
  back,
  staff = false,
  canRefund = false,
  extra,
}: {
  code: string;
  back: { href: string; label: string };
  staff?: boolean;
  canRefund?: boolean;
  /** Shown under the detail once the purchase loaded (the back office history). */
  extra?: ReactNode;
}) {
  // On a fresh load the access token is restored by a refresh: asking before it ends goes out
  // without a session, and the API answers 404 for a purchase it would show.
  const { status } = useAuth();
  const query = useQuery({
    queryKey: purchaseKey(code),
    queryFn: () => api<PurchaseDetail>(`/purchases/${encodeURIComponent(code)}`),
    enabled: status !== 'loading',
  });
  const purchase = query.data;

  return (
    <div className="flex flex-col">
      <Link
        href={back.href}
        className="mb-3 inline-flex w-fit items-center gap-1 text-[13px] font-semibold text-act hover:underline"
      >
        <ChevronLeft aria-hidden className="size-4" />
        {back.label}
      </Link>
      {purchase ? (
        <>
          <PageHeader
            title={`Compra ${purchase.code}`}
            badge={<PurchaseStatusTag status={purchase.status} />}
            description={`Hecha el ${formatDateTime(purchase.createdAt)}.`}
          />
          <PurchaseDetailView
            purchase={purchase}
            staff={staff}
            canRefund={canRefund}
            boardingHref={(t) => `/compra/${purchase.code}/boletos/${t}`}
          />
          {extra ? <div className="mt-6">{extra}</div> : null}
        </>
      ) : query.isError ? (
        query.error instanceof ApiRequestError &&
        (query.error.status === 404 || query.error.status === 403) ? (
          <EmptyState
            title="No encontramos la compra"
            action={
              <Button asChild variant="line">
                <Link href={back.href}>{back.label}</Link>
              </Button>
            }
          >
            Revisá el código. Solo ves las compras que te corresponden.
          </EmptyState>
        ) : (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        )
      ) : (
        <div aria-busy="true" aria-label="Cargando la compra" className="flex flex-col gap-4">
          <div className="skeleton h-8 w-64" />
          <div className="skeleton h-5 w-80" />
          <div className="skeleton h-48 w-full" />
          <div className="skeleton h-48 w-full" />
        </div>
      )}
    </div>
  );
}
