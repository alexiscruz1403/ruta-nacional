import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PurchaseSkeleton } from '@/features/purchase/purchase-skeleton';
import { PurchasePage } from '@/features/purchase/purchase-page';

export const metadata: Metadata = { title: 'Tu compra', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // The signed link and the payment result come in the query string.
  return (
    <Suspense fallback={<PurchaseSkeleton />}>
      <PurchasePage code={code} />
    </Suspense>
  );
}
