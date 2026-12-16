import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TableSkeleton } from '@/components/ui/states';
import { PurchasesPage } from '@/features/purchases/purchases-page';

export const metadata: Metadata = { title: 'Compras' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<TableSkeleton columns={6} />}>
      <PurchasesPage />
    </Suspense>
  );
}
