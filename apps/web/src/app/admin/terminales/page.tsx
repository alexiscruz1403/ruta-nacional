import type { Metadata } from 'next';
import { TerminalsPage } from '@/features/terminals/terminals-page';

export const metadata: Metadata = { title: 'Terminales' };

export default function Page() {
  return <TerminalsPage />;
}
