import type { Metadata } from 'next';
import { Suspense } from 'react';
import { BoardingPass, BoardingPassSkeleton } from '@/features/purchase/boarding-pass';

export const metadata: Metadata = { title: 'Boleto para embarcar', robots: { index: false } };

export default async function Page({
  params,
}: {
  params: Promise<{ code: string; ticketCode: string }>;
}) {
  const { code, ticketCode } = await params;
  // The email's signed link comes in the query string.
  return (
    <Suspense fallback={<BoardingPassSkeleton />}>
      <BoardingPass code={code} ticketCode={ticketCode} />
    </Suspense>
  );
}
