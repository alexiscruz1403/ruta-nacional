'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { passwordSchema } from '@boleteria/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api-client';

const schema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, {
    message: 'Las contraseñas no coinciden.',
    path: ['confirm'],
  });
type Values = z.infer<typeof schema>;

export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    try {
      await api('/auth/reset-password', {
        method: 'POST',
        json: { token, password },
        noRefresh: true,
      });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos cambiar la contraseña.');
    }
  });

  if (done) {
    return (
      <Notice tone="ok" title="Listo, cambiaste tu contraseña">
        Cerramos tus sesiones abiertas.{' '}
        <Link href="/login" className="font-semibold text-act underline">
          Ingresá con la nueva
        </Link>
      </Notice>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {error ? (
        <Notice tone="bad" title="No pudimos cambiar la contraseña">
          {error}{' '}
          <Link href="/recuperar" className="font-semibold text-act underline">
            Pedí un enlace nuevo
          </Link>
        </Notice>
      ) : null}
      <Field
        label="Contraseña nueva"
        error={errors.password?.message}
        hint="Al menos 8 caracteres."
      >
        {(p) => (
          <Input
            type="password"
            autoComplete="new-password"
            {...p}
            {...form.register('password')}
          />
        )}
      </Field>
      <Field label="Repetí la contraseña" error={errors.confirm?.message}>
        {(p) => (
          <Input type="password" autoComplete="new-password" {...p} {...form.register('confirm')} />
        )}
      </Field>
      <Button type="submit" size="lg" loading={isSubmitting}>
        {isSubmitting ? 'Guardando…' : 'Guardar la contraseña nueva'}
      </Button>
    </form>
  );
}
