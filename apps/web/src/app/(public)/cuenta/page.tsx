import type { Metadata } from 'next';
import { MyPurchases } from '@/features/account/my-purchases';

export const metadata: Metadata = { title: 'Mis compras', robots: { index: false } };

export default function Page() {
  return <MyPurchases />;
}
