import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BoxOfficePage } from '@/features/box-office/box-office-page';

export const metadata: Metadata = { title: 'Ventanilla' };

export default function Page() {
  return (
    <Suspense>
      <BoxOfficePage />
    </Suspense>
  );
}
