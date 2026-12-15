import type { Metadata } from 'next';
import { LayoutEditorPage } from '@/features/seat-layouts/layout-editor';

export const metadata: Metadata = { title: 'Plano de asientos' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LayoutEditorPage id={id} />;
}
