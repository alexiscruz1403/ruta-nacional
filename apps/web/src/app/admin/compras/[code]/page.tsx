import type { Metadata } from 'next';
import { AdminPurchase } from '@/features/purchases/admin-purchase';

export const metadata: Metadata = { title: 'Detalle de compra' };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <AdminPurchase code={code} />;
}
