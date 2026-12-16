import type { Metadata } from 'next';
import { VerifyTicket } from '@/features/purchase/verify-ticket';

export const metadata: Metadata = { title: 'Verificar boleto', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ payload: string }> }) {
  const { payload } = await params;
  return <VerifyTicket payload={payload} />;
}
