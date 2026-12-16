import type { Metadata } from 'next';
import { PaymentSimulator } from '@/features/purchase/payment-simulator';

export const metadata: Metadata = { title: 'Pago de prueba', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return <PaymentSimulator orderId={orderId} />;
}
