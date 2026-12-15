import type { Metadata } from 'next';
import { DriversPage } from '@/features/drivers/drivers-page';

export const metadata: Metadata = { title: 'Conductores' };

export default function Page() {
  return <DriversPage />;
}
