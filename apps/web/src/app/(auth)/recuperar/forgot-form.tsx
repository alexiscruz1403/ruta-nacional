'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { type ForgotPasswordInput, forgotPasswordSchema } from '@boleteria/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api-client';

export function ForgotForm() {
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api('/auth/forgot-password', { method: 'POST', json: values, noRefresh: true });
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos enviar el enlace. Probá de nuevo.');
    }
  });

  if (sent) {
    // Same message whether the email exists or not.
    return (
      <Notice tone="ok" title="Revisá tu email">
        Si hay una cuenta con ese email, te mandamos un enlace para elegir una contraseña nueva.
        Vence en 1 hora.{' '}
        <Link href="/login" className="font-semibold text-act underline">
          Volver a ingresar
        </Link>
      </Notice>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {error ? (
        <Notice tone="bad" title="No pudimos enviar el enlace">
          {error}
        </Notice>
      ) : null}
      <Field label="Email" error={errors.email?.message}>
        {(p) => <Input type="email" autoComplete="email" {...p} {...form.register('email')} />}
      </Field>
      <Button type="submit" size="lg" needsConnection loading={isSubmitting}>
        {isSubmitting ? 'Enviando…' : 'Enviarme el enlace'}
      </Button>
      <Link
        href="/login"
        className="text-center text-[13px] text-act underline-offset-2 hover:underline"
      >
        Volver a ingresar
      </Link>
    </form>
  );
}
