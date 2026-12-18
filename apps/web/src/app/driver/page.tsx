import type { Metadata } from 'next';
import { TodayPage } from '@/features/driver/today-page';

export const metadata: Metadata = { title: 'Mis viajes' };

export default function Page() {
  return <TodayPage />;
}
