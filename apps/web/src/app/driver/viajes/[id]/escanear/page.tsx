import type { Metadata } from 'next';
import { ScanPage } from '@/features/driver/scan-page';

export const metadata: Metadata = { title: 'Escanear' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ScanPage tripId={id} />;
}
