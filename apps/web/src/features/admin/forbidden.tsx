import { type Role, ROLE_LABELS } from '@boleteria/shared';
import { Lock } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

/** 403 with a lock and an explanation by role, never a silent redirect (docs/DESIGN.md §3.2). */
export function Forbidden({ role, home }: { role: Role; home: string }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <Lock aria-hidden className="size-8 text-ink-3" />
      <h1 className="h1">Sin permiso</h1>
      <p className="max-w-[56ch] text-ink-2">
        Ingresaste como <strong>{ROLE_LABELS[role]}</strong> y esta sección no está disponible para
        tu rol. Si la necesitás, pedile acceso a quien administra el sistema.
      </p>
      <Button asChild variant="line" className="mt-2">
        <Link href={home}>Volver al inicio</Link>
      </Button>
    </div>
  );
}
