'use client';

import { type AuditLogEntry, type ListAuditLogsQuery, type Paginated } from '@boleteria/shared';
import { useQuery } from '@tanstack/react-query';
import { keepPreviousOnline } from '@/lib/offline/keep-previous';
import { purchaseKey } from '@/features/checkout/use-purchase';
import { api, toQuery } from '@/lib/api-client';

/** GET /audit-logs (admins). */
export function useAuditLogs(params: Partial<ListAuditLogsQuery>) {
  return useQuery({
    queryKey: ['audit-logs', params],
    queryFn: () => api<Paginated<AuditLogEntry>>(`/audit-logs${toQuery(params)}`),
    placeholderData: keepPreviousOnline,
  });
}

/** Under the purchase key, so every change to the purchase refreshes its history too. */
export function usePurchaseHistory(code: string) {
  return useQuery({
    queryKey: [...purchaseKey(code), 'history'],
    queryFn: () => api<AuditLogEntry[]>(`/purchases/${encodeURIComponent(code)}/history`),
  });
}

/** Under ['trips', id], which the trip actions invalidate. */
export function useTripHistory(tripId: string) {
  return useQuery({
    queryKey: ['trips', tripId, 'history'],
    queryFn: () => api<AuditLogEntry[]>(`/trips/${tripId}/history`),
  });
}
