import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListFallback } from '@/components/ui/skeletons';
import { ReportsPage } from '@/features/reports/reports-page';

export const metadata: Metadata = { title: 'Reportes' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<ListFallback title="Reportes" columns={6} />}>
      <ReportsPage />
    </Suspense>
  );
}
