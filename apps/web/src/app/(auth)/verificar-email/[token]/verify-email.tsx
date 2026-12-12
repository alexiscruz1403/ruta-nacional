'use client';

import { useMutation } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { Notice } from '@/components/ui/notice';
import { api } from '@/lib/api-client';

export function VerifyEmail({ token }: { token: string }) {
  const verify = useMutation({
    mutationFn: () =>
      api('/auth/verify-email', { method: 'POST', json: { token }, noRefresh: true }),
  });
  const started = useRef(false);

  useEffect(() => {
    // Strict mode runs effects twice; the token is single use.
    if (started.current) return;
    started.current = true;
    verify.mutate();
  }, [verify]);

  if (verify.isSuccess) {
    return (
      <Notice tone="ok" title="Confirmaste tu email">
        Desde ahora vas a ver en Mis compras las compras hechas con este email.{' '}
        <Link href="/" className="font-semibold text-act underline">
          Ir al inicio
        </Link>
      </Notice>
    );
  }
  if (verify.isError) {
    return (
      <Notice tone="bad" title="No pudimos confirmar tu email">
        {verify.error.message}
      </Notice>
    );
  }
  return (
    <p role="status" className="flex items-center gap-2 text-ink-2">
      <LoaderCircle aria-hidden className="size-[18px] animate-spin" />
      Confirmando tu email…
    </p>
  );
}
