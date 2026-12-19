'use client';

import { PurchaseHistorySection } from '@/features/audit/history-section';
import { useAuth } from '@/features/auth/auth-provider';
import { PurchaseDetailPage } from '@/features/purchase/purchase-detail-page';

/** `/admin/compras/[code]`: the purchase with cancel for staff and manual refunds for admins. */
export function AdminPurchase({ code }: { code: string }) {
  const { user } = useAuth();
  return (
    <PurchaseDetailPage
      code={code}
      back={{ href: '/admin/compras', label: 'Compras' }}
      staff
      canRefund={user?.role === 'ADMIN'}
      extra={<PurchaseHistorySection code={code} />}
    />
  );
}
