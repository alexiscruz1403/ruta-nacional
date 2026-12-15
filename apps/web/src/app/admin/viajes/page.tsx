import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TableSkeleton } from '@/components/ui/states';
import { TripsPage } from '@/features/trips/trips-page';

export const metadata: Metadata = { title: 'Viajes' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<TableSkeleton columns={5} />}>
      <TripsPage />
    </Suspense>
  );
}
