'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type RegisterInput, registerSchema } from '@boleteria/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { useAuth } from '@/features/auth/auth-provider';
import { applyApiErrors } from '@/lib/form';

export function RegisterForm() {
  const { register: signUp } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const user = await signUp(values);
      setSentTo(user.email);
    } catch (e) {
      setError(applyApiErrors(e, form.setError) || null);
    }
  });

  if (sentTo) {
    return (
      <Notice tone="ok" title="Revisá tu email" action={undefined}>
        Te mandamos un enlace a <strong>{sentTo}</strong> para confirmar tu cuenta. Cuando lo
        confirmes, vas a ver en Mis compras todo lo que compraste con ese email.{' '}
        <Link href="/" className="font-semibold text-act underline">
          Ir al inicio
        </Link>
      </Notice>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {error ? (
        <Notice tone="bad" title="No pudimos crear la cuenta">
          {error}
        </Notice>
      ) : null}
      <Field label="Nombre y apellido" error={errors.fullName?.message}>
        {(p) => <Input autoComplete="name" {...p} {...form.register('fullName')} />}
      </Field>
      <Field
        label="Email"
        error={errors.email?.message}
        hint="Usá el mismo email con el que comprás: así vinculamos tus compras."
      >
        {(p) => <Input type="email" autoComplete="email" {...p} {...form.register('email')} />}
      </Field>
      <Field label="Contraseña" error={errors.password?.message} hint="Al menos 8 caracteres.">
        {(p) => (
          <Input
            type="password"
            autoComplete="new-password"
            {...p}
            {...form.register('password')}
          />
        )}
      </Field>
      <Button type="submit" size="lg" loading={isSubmitting}>
        {isSubmitting ? 'Creando la cuenta…' : 'Crear mi cuenta'}
      </Button>
      <p className="text-center text-[13px] text-ink-2">
        ¿Ya tenés cuenta?{' '}
        <Link href="/login" className="font-semibold text-act underline-offset-2 hover:underline">
          Ingresá
        </Link>
      </p>
    </form>
  );
}
