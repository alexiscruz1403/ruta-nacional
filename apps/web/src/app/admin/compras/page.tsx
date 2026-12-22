import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListFallback } from '@/components/ui/skeletons';
import { PurchasesPage } from '@/features/purchases/purchases-page';

export const metadata: Metadata = { title: 'Compras' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<ListFallback title="Compras" columns={6} />}>
      <PurchasesPage />
    </Suspense>
  );
}
