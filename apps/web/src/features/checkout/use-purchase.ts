'use client';

import { type PurchaseDetail } from '@boleteria/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useTransition } from 'react';
import { toast } from 'sonner';
import { api, toQuery } from '@/lib/api-client';
import { dayOfInstant } from '@/lib/format';
import { clearActiveHold } from './active-hold';

/**
 * Back to the seats step with the same trip, segment and passenger count. With the hold kept
 * the purchase goes along, so the map shows its seats as the buyer's own.
 */
export function seatsUrl(p: PurchaseDetail, hold: 'kept' | 'released' | 'expired'): string {
  return `/viaje/${p.trip.id}/asientos${toQuery({
    from: p.fromOrder,
    to: p.toOrder,
    passengers: p.tickets.length,
    compra: hold === 'kept' ? p.code : undefined,
    vencido: hold === 'expired' ? 1 : undefined,
  })}`;
}

/** Back to the results of the search that led to this purchase's segment and day. */
export function searchUrl(p: PurchaseDetail): string {
  return `/buscar${toQuery({
    origin: p.origin.stopId,
    destination: p.destination.stopId,
    date: dayOfInstant(p.segmentDepartureAt),
    passengers: p.tickets.length,
  })}`;
}

export const purchaseKey = (code: string) => ['purchase', code] as const;

/**
 * The purchase being checked out. The server is the source of truth (the cookie authorizes);
 * an expired or cancelled hold sends the buyer back to the seats.
 */
export function usePurchase(code: string) {
  const router = useRouter();
  const query = useQuery({
    queryKey: purchaseKey(code),
    queryFn: () => api<PurchaseDetail>(`/purchases/${encodeURIComponent(code)}`),
    staleTime: 0,
  });
  const purchase = query.data;
  useEffect(() => {
    if (purchase && purchase.status !== 'PENDING_PAYMENT') {
      clearActiveHold(purchase.code);
      router.replace(seatsUrl(purchase, 'expired'));
    }
  }, [purchase, router]);

  const onExpire = useCallback(() => {
    if (!purchase) return;
    clearActiveHold(purchase.code);
    router.replace(seatsUrl(purchase, 'expired'));
  }, [purchase, router]);

  return { query, purchase, onExpire };
}

/**
 * "Liberar asientos y volver": drops the hold and goes back to the map.
 * `isPending` lasts until the seats page is ready.
 */
export function useReleaseHolds(purchase: PurchaseDetail | undefined) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const mutation = useMutation({
    mutationFn: () =>
      api<void>(`/purchases/${encodeURIComponent(purchase!.code)}/holds`, { method: 'DELETE' }),
    onSuccess: () => {
      if (!purchase) return;
      clearActiveHold(purchase.code);
      startNavigation(() => router.push(seatsUrl(purchase, 'released')));
    },
    onError: () => toast.error('No pudimos liberar los asientos. Probá de nuevo.'),
  });
  return { mutate: () => mutation.mutate(), isPending: mutation.isPending || navigating };
}
