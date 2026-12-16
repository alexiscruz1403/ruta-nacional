'use client';

import { type PurchaseDetail } from '@boleteria/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useTransition } from 'react';
import { toast } from 'sonner';
import { api, toQuery } from '@/lib/api-client';

/** Back to the seats step with the same trip, segment and passenger count. */
export function seatsUrl(p: PurchaseDetail, expired = false): string {
  return `/viaje/${p.trip.id}/asientos${toQuery({
    from: p.fromOrder,
    to: p.toOrder,
    passengers: p.tickets.length,
    vencido: expired ? 1 : undefined,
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
      router.replace(seatsUrl(purchase, true));
    }
  }, [purchase, router]);

  const onExpire = useCallback(() => {
    if (purchase) router.replace(seatsUrl(purchase, true));
  }, [purchase, router]);

  return { query, purchase, onExpire };
}

/**
 * "Cambiar asientos" and "Liberar asientos": drops the hold and goes back to the map.
 * `isPending` lasts until the seats page is ready.
 */
export function useReleaseHolds(purchase: PurchaseDetail | undefined) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  const mutation = useMutation({
    mutationFn: () =>
      api<void>(`/purchases/${encodeURIComponent(purchase!.code)}/holds`, { method: 'DELETE' }),
    onSuccess: () => {
      if (purchase) startNavigation(() => router.push(seatsUrl(purchase)));
    },
    onError: () => toast.error('No pudimos liberar los asientos. Probá de nuevo.'),
  });
  return { mutate: () => mutation.mutate(), isPending: mutation.isPending || navigating };
}
