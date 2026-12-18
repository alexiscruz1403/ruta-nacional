import type { Metadata } from 'next';
import { DriverTripPage } from '@/features/driver/trip-page';

export const metadata: Metadata = { title: 'Viaje' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DriverTripPage tripId={id} />;
}
