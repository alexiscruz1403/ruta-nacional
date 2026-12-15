import type { Metadata } from 'next';
import { LayoutsPage } from '@/features/seat-layouts/layouts-page';

export const metadata: Metadata = { title: 'Planos' };

export default function Page() {
  return <LayoutsPage />;
}
