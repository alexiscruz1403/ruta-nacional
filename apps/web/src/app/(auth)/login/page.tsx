import type { Metadata } from 'next';
import { Suspense } from 'react';
import { FormSkeleton } from '@/components/ui/skeletons';
import { getPublicCompany } from '@/features/public/company';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Ingresar' };

export default async function LoginPage() {
  const company = await getPublicCompany();
  return (
    <>
      <h1 className="h1 mb-2">Ingresar</h1>
      <p className="mb-8 text-ink-2">Con tu cuenta ves tus compras y tus boletos.</p>
      <Suspense fallback={<FormSkeleton fields={2} columns={1} />}>
        <LoginForm resetsDaily={company?.resetsDaily ?? false} />
      </Suspense>
    </>
  );
}
