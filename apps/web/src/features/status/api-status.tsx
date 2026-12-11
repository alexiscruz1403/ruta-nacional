'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, LoaderCircle, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';

interface Health {
  status: 'ok';
  db: 'ok';
  uptime: number;
}

/** Stage 0 smoke check: the web reaches the API, and the API reaches the database. */
export function ApiStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => api<Health>('/health'),
    retry: false,
  });

  if (health.isPending) {
    return (
      <p role="status" className="flex items-center gap-2 text-ink-2">
        <LoaderCircle aria-hidden className="size-[18px] animate-spin" />
        Consultando el estado del sistema…
      </p>
    );
  }

  if (health.isError) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="flex items-center gap-2 rounded-sm bg-bad-t px-3 py-2 font-semibold text-bad">
          <CircleAlert aria-hidden className="size-[18px]" />
          La API no responde
        </p>
        <p className="text-ink-2">{health.error.message}</p>
        <Button variant="line" onClick={() => void health.refetch()}>
          <RotateCw aria-hidden />
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <p
      role="status"
      className="flex w-fit items-center gap-2 rounded-sm bg-ok-t px-3 py-2 font-semibold text-ok"
    >
      <CircleCheck aria-hidden className="size-[18px]" />
      API disponible, base de datos conectada
    </p>
  );
}
