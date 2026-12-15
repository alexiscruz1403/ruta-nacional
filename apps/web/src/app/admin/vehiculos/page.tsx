import type { Metadata } from 'next';
import { VehiclesPage } from '@/features/vehicles/vehicles-page';

export const metadata: Metadata = { title: 'Vehículos' };

export default function Page() {
  return <VehiclesPage />;
}
