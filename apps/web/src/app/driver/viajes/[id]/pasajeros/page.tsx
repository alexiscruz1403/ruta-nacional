import type { Metadata } from 'next';
import { PassengersPage } from '@/features/driver/passengers-page';

export const metadata: Metadata = { title: 'Pasajeros' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PassengersPage tripId={id} />;
}
