'use client';

import { PurchaseDetailPage } from '@/features/purchase/purchase-detail-page';

/** `/cuenta/compras/[code]`: detail of one of the account's purchases. */
export function AccountPurchase({ code }: { code: string }) {
  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-6 sm:px-6">
      <PurchaseDetailPage code={code} back={{ href: '/cuenta', label: 'Mis compras' }} />
    </div>
  );
}
