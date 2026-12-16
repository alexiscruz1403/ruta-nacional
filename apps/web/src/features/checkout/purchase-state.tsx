'use client';

import { type UseQueryResult } from '@tanstack/react-query';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState } from '@/components/ui/states';
import { ApiRequestError } from '@/lib/api-client';

/** Loading, missing (404: no cookie or wrong code) and error states of a checkout page. */
export function PurchaseState({ query }: { query: UseQueryResult<unknown> }) {
  if (query.isError) {
    const missing = query.error instanceof ApiRequestError && query.error.status === 404;
    return missing ? (
      <EmptyState
        title="No encontramos esta reserva"
        action={
          <Button asChild>
            <Link href="/">Buscar pasajes</Link>
          </Button>
        }
      >
        La reserva se abre solo en el navegador donde elegiste los asientos. Si venció o la
        liberaste, buscá el viaje de nuevo.
      </EmptyState>
    ) : (
      <ErrorState error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  return (
    <div aria-busy="true" aria-label="Cargando la reserva" className="flex flex-col gap-4">
      <div className="skeleton h-9 w-2/3 max-w-md" />
      <div className="skeleton h-48" />
      <div className="skeleton h-48" />
    </div>
  );
}
