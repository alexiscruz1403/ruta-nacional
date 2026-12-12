'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type LoginInput, loginSchema } from '@boleteria/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useAuth } from '@/features/auth/auth-provider';
import { homeFor, safeNext } from '@/features/auth/redirect';
import { ApiRequestError } from '@/lib/api-client';

export function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const user = await login(values);
      router.replace(next ?? homeFor(user));
    } catch (e) {
      setError(
        e instanceof ApiRequestError && e.status === 429
          ? e.message
          : e instanceof ApiRequestError && e.status === 401
            ? 'El email o la contraseña no son correctos. Después de 5 intentos vas a tener que esperar 1 minuto.'
            : e instanceof Error
              ? e.message
              : 'No pudimos ingresar. Probá de nuevo.',
      );
    }
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {error ? (
        <Notice tone="bad" title="No pudimos ingresar">
          {error}
        </Notice>
      ) : null}
      <Field label="Email" error={errors.email?.message}>
        {(p) => <Input type="email" autoComplete="username" {...p} {...form.register('email')} />}
      </Field>
      <Field label="Contraseña" error={errors.password?.message}>
        {(p) => (
          <Input
            type="password"
            autoComplete="current-password"
            {...p}
            {...form.register('password')}
          />
        )}
      </Field>
      <div className="-mt-2 text-right text-[13px]">
        <Link href="/recuperar" className="text-act underline-offset-2 hover:underline">
          Olvidé mi contraseña
        </Link>
      </div>
      <Button type="submit" size="lg" loading={isSubmitting}>
        {isSubmitting ? 'Ingresando…' : 'Ingresar'}
      </Button>
      <p className="text-center text-[13px] text-ink-2">
        ¿No tenés cuenta?{' '}
        <Link
          href="/registro"
          className="font-semibold text-act underline-offset-2 hover:underline"
        >
          Creá una
        </Link>
        . Para comprar pasajes no hace falta.
      </p>
    </form>
  );
}
