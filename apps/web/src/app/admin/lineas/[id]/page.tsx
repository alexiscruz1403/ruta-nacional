import type { Metadata } from 'next';
import { LineDetailPage } from '@/features/lines/line-detail';

export const metadata: Metadata = { title: 'Línea' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LineDetailPage id={id} />;
}
