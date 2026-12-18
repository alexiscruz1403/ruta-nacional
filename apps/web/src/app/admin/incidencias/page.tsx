import type { Metadata } from 'next';
import { IncidentsPage } from '@/features/incidents/incidents-page';

export const metadata: Metadata = { title: 'Incidencias' };

export default function Page() {
  return <IncidentsPage />;
}
