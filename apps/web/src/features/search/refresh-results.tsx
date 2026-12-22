'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { RefreshControl } from '@/components/ui/refresh-button';

/** The results are rendered on the server: asks for them again, keeping the current ones. */
export function RefreshResults({ updatedAt }: { updatedAt: number }) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  return (
    <RefreshControl
      refresh={() => startTransition(() => router.refresh())}
      refreshing={refreshing}
      updatedAt={updatedAt}
    />
  );
}
