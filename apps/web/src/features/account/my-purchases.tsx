'use client';

import { type Paginated, type PurchaseListItem } from '@boleteria/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Paginator } from '@/components/ui/data-table';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';
import { PurchasesTable } from '@/features/purchase/purchases-table';
import { api, toQuery } from '@/lib/api-client';

const LIMIT = 20;

/**
 * `/cuenta`: Mis compras (docs/DESIGN.md §6.1). Purchases are linked by the confirmed email of
 * the account, so without a session the page explains how to see the history.
 */
export function MyPurchases() {
  const { status, user } = useAuth();
  const router = useRouter();
  const [page, setPage] = useState(1);
  const customer = user?.role === 'CUSTOMER';
  const query = useQuery({
    queryKey: ['purchases', 'mine', page],
    queryFn: () =>
      api<Paginated<PurchaseListItem>>(`/me/purchases${toQuery({ page, limit: LIMIT })}`),
    enabled: customer,
    placeholderData: keepPreviousData,
  });

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col px-4 py-6 sm:px-6">
      <PageHeader
        title="Mis compras"
        description={
          customer
            ? 'Las compras hechas con el email de tu cuenta, también las que hiciste sin ingresar.'
            : undefined
        }
      />
      {status === 'loading' ? (
        <Sheet>
          <TableSkeleton rows={4} columns={5} />
        </Sheet>
      ) : !user ? (
        <Sheet>
          <EmptyState
            title="Tu historial de compras"
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild>
                  <Link href="/login?next=%2Fcuenta">Ingresar</Link>
                </Button>
                <Button asChild variant="line">
                  <Link href="/registro">Crear cuenta</Link>
                </Button>
              </div>
            }
          >
            Ingresá o creá una cuenta con el email que usaste al comprar y, cuando lo confirmes, vas
            a ver acá todas tus compras. Para comprar no hace falta: los boletos y el enlace a cada
            compra te llegan por email.
          </EmptyState>
        </Sheet>
      ) : !customer ? (
        <Sheet>
          <EmptyState
            title="Esta es una cuenta de la empresa"
            action={
              <Button asChild variant="line">
                <Link href="/admin/compras">Ir a Compras</Link>
              </Button>
            }
          >
            Las compras de los pasajeros se ven en el backoffice.
          </EmptyState>
        </Sheet>
      ) : (
        <Sheet className="overflow-hidden">
          {query.isError ? (
            <ErrorState error={query.error} onRetry={() => void query.refetch()} />
          ) : !query.data ? (
            <TableSkeleton rows={4} columns={5} />
          ) : query.data.data.length === 0 ? (
            <EmptyState
              title="Todavía no compraste"
              action={
                <Button asChild>
                  <Link href="/">Buscar un viaje</Link>
                </Button>
              }
            >
              Cuando compres con {user.email}, tus boletos van a aparecer acá.
            </EmptyState>
          ) : (
            <>
              <PurchasesTable
                rows={query.data.data}
                onOpen={(r) => router.push(`/cuenta/compras/${r.code}`)}
              />
              <Paginator
                page={page}
                limit={LIMIT}
                total={query.data.meta.total}
                onPageChange={setPage}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
