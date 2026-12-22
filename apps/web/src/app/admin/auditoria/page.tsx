import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ListFallback } from '@/components/ui/skeletons';
import { AuditPage } from '@/features/audit/audit-page';

export const metadata: Metadata = { title: 'Auditoría' };

export default function Page() {
  return (
    // The filters live in the URL (useSearchParams needs a Suspense boundary).
    <Suspense fallback={<ListFallback title="Auditoría" columns={5} />}>
      <AuditPage />
    </Suspense>
  );
}
