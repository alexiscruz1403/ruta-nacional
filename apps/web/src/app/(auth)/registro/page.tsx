import type { Metadata } from 'next';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Crear cuenta' };

export default function RegisterPage() {
  return (
    <>
      <h1 className="h1 mb-2">Crear cuenta</h1>
      <p className="mb-8 text-ink-2">
        Con una cuenta ves el historial de tus compras. Para comprar pasajes no hace falta.
      </p>
      <RegisterForm />
    </>
  );
}
