'use client';

import { Settings } from 'lucide-react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { Sheet } from '@/components/ui/sheet';
import { EmptyState } from '@/components/ui/states';
import { useAuth } from '@/features/auth/auth-provider';

/** Placeholder: the figures band, sales and departures arrive with trips and sales (stages 3-8). */
export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = user?.fullName.split(' ')[0];
  return (
    <>
      <PageHeader
        title="Tablero"
        description={`Hola, ${firstName}. Este es el resumen de la operación.`}
      />
      <Sheet>
        <EmptyState
          title="Todavía no hay viajes"
          action={
            user?.role === 'ADMIN' ? (
              <Button asChild variant="line">
                <Link href="/admin/empresa">
                  <Settings aria-hidden />
                  Revisar la configuración
                </Link>
              </Button>
            ) : undefined
          }
        >
          Cuando haya líneas y horarios cargados, acá vas a ver las ventas del día, la ocupación y
          las próximas salidas.
        </EmptyState>
      </Sheet>
    </>
  );
}
