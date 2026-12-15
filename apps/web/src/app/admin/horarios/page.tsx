import type { Metadata } from 'next';
import { SchedulesPage } from '@/features/schedules/schedules-page';

export const metadata: Metadata = { title: 'Horarios' };

export default function Page() {
  return <SchedulesPage />;
}
