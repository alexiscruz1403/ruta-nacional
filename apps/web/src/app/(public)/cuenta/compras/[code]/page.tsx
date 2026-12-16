import type { Metadata } from 'next';
import { AccountPurchase } from '@/features/account/account-purchase';

export const metadata: Metadata = { title: 'Detalle de compra', robots: { index: false } };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <AccountPurchase code={code} />;
}
