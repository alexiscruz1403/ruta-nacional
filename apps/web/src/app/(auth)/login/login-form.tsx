'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  DEMO_PASSWORD,
  DEMO_USERS,
  type DemoUser,
  type LoginInput,
  ROLE_LABELS,
  loginSchema,
} from '@boleteria/shared';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input, PasswordInput } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useAuth } from '@/features/auth/auth-provider';
import { homeFor, safeNext } from '@/features/auth/redirect';
import { ApiRequestError } from '@/lib/api-client';

export function LoginForm({ resetsDaily }: { resetsDaily: boolean }) {
  const { login } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [error, setError] = useState<string | null>(null);
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const { errors, isSubmitting } = form.formState;

  const [entering, setEntering] = useState<string | null>(null);

  const enter = async (values: LoginInput, target: string | null) => {
    setError(null);
    try {
      const user = await login(values);
      router.replace(target ?? homeFor(user));
      return true;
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
      return false;
    }
  };

  const onSubmit = form.handleSubmit(async (values) => {
    await enter(values, next);
  });

  // `next` is ignored: it may belong to another role than the one chosen here.
  const enterAs = async (demo: DemoUser) => {
    setEntering(demo.email);
    const ok = await enter({ email: demo.email, password: DEMO_PASSWORD }, null);
    if (!ok) setEntering(null);
  };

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
          <PasswordInput autoComplete="current-password" {...p} {...form.register('password')} />
        )}
      </Field>
      <div className="-mt-2 text-right text-[13px]">
        <Link href="/recuperar" className="text-act underline-offset-2 hover:underline">
          Olvidé mi contraseña
        </Link>
      </div>
      <Button
        type="submit"
        size="lg"
        needsConnection
        loading={isSubmitting}
        disabled={entering !== null}
      >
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
      <section
        aria-labelledby="demo-title"
        className="flex flex-col gap-3 border-t border-rule pt-5"
      >
        <div>
          <h2 id="demo-title" className="font-semibold">
            Entrar como...
          </h2>
          <p className="text-[13px] text-ink-3">
            Cuentas de demostración, una por rol. Entrás con un clic, sin contraseña.
            {resetsDaily ? ' Los datos se reinician todos los días a la medianoche.' : null}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {DEMO_USERS.map((demo) => (
            <Button
              key={demo.email}
              type="button"
              variant="line"
              needsConnection
              loading={entering === demo.email}
              disabled={isSubmitting || entering !== null}
              aria-label={`Entrar como ${ROLE_LABELS[demo.role]}`}
              onClick={() => void enterAs(demo)}
              className="last:odd:col-span-2"
            >
              {ROLE_LABELS[demo.role]}
            </Button>
          ))}
        </div>
      </section>
    </form>
  );
}
