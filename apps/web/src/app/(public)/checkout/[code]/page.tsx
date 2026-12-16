import type { Metadata } from 'next';
import { PassengersStep } from '@/features/checkout/passengers-step';

export const metadata: Metadata = { title: 'Pasajeros', robots: { index: false } };

export default async function CheckoutPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <PassengersStep code={code} />;
}
