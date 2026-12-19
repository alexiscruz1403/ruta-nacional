import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TableSkeleton } from '@/components/ui/states';
import { AuditPage } from '@/features/audit/audit-page';

export const metadata: Metadata = { title: 'Auditoría' };

export default function Page() {
  return (
    // The filters live in the URL (useSearchParams needs a Suspense boundary).
    <Suspense fallback={<TableSkeleton columns={5} />}>
      <AuditPage />
    </Suspense>
  );
}
