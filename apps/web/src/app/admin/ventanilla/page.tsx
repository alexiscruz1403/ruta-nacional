import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListFallback } from '@/components/ui/skeletons';
import { BoxOfficePage } from '@/features/box-office/box-office-page';

export const metadata: Metadata = { title: 'Ventanilla' };

export default function Page() {
  return (
    <Suspense fallback={<ListFallback title="Ventanilla" />}>
      <BoxOfficePage />
    </Suspense>
  );
}
