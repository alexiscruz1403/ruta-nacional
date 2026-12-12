import type { Metadata } from 'next';
import { ForgotForm } from './forgot-form';

export const metadata: Metadata = { title: 'Recuperar contraseña' };

export default function ForgotPage() {
  return (
    <>
      <h1 className="h1 mb-2">Recuperar contraseña</h1>
      <p className="mb-8 text-ink-2">Te mandamos un enlace para elegir una contraseña nueva.</p>
      <ForgotForm />
    </>
  );
}
