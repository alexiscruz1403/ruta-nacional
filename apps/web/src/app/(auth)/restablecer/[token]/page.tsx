import type { Metadata } from 'next';
import { ResetForm } from './reset-form';

export const metadata: Metadata = { title: 'Restablecer contraseña' };

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <>
      <h1 className="h1 mb-2">Contraseña nueva</h1>
      <p className="mb-8 text-ink-2">Elegí la contraseña que vas a usar para ingresar.</p>
      <ResetForm token={token} />
    </>
  );
}
