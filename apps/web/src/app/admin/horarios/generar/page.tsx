import type { Metadata } from 'next';
import { GeneratorPage } from '@/features/schedules/generator-page';

export const metadata: Metadata = { title: 'Generar viajes' };

export default function Page() {
  return <GeneratorPage />;
}
