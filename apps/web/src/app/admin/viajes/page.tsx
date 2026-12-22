import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListFallback } from '@/components/ui/skeletons';
import { TripsPage } from '@/features/trips/trips-page';

export const metadata: Metadata = { title: 'Viajes' };

export default function Page() {
  // The filters live in the URL (useSearchParams needs a Suspense boundary).
  return (
    <Suspense fallback={<ListFallback title="Viajes" columns={5} />}>
      <TripsPage />
    </Suspense>
  );
}
