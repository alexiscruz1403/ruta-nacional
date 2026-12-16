import type { Metadata } from 'next';
import { SummaryStep } from '@/features/checkout/summary-step';

export const metadata: Metadata = { title: 'Resumen y pago', robots: { index: false } };

export default async function SummaryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <SummaryStep code={code} />;
}
