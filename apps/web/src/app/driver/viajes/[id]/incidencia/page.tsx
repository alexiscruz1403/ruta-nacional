import type { Metadata } from 'next';
import { IncidentPage } from '@/features/driver/incident-page';

export const metadata: Metadata = { title: 'Reportar incidencia' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <IncidentPage tripId={id} />;
}
