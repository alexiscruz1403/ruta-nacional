import type { Metadata } from 'next';
import { StopsPage } from '@/features/stops/stops-page';

export const metadata: Metadata = { title: 'Paradas' };

export default function Page() {
  return <StopsPage />;
}
