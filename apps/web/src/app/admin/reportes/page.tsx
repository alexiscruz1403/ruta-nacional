import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TableSkeleton } from '@/components/ui/states';
import { ReportsPage } from '@/features/reports/reports-page';

export const metadata: Metadata = { title: 'Reportes' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<TableSkeleton columns={6} />}>
      <ReportsPage />
    </Suspense>
  );
}
