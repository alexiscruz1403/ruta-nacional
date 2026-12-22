'use client';

import { dateInBuenosAires } from '@boleteria/shared';
import { House, type LucideIcon, ScanLine, TriangleAlert, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { PageTransition } from '@/components/page-transition';
import { Forbidden } from '@/features/admin/forbidden';
import { useAuth } from '@/features/auth/auth-provider';
import { homeFor } from '@/features/auth/redirect';
import { cn } from '@/lib/utils';
import { useDriverTrips } from './driver-api';
import { DriverSkeleton } from './driver-skeleton';
import { OfflineProvider } from './offline-provider';

const TRIP_PATH = /^\/driver\/viajes\/([^/]+)/;

function NavItem({
  href,
  label,
  icon: Icon,
  current,
  scan,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  current: boolean;
  scan?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex min-h-[60px] flex-1 flex-col items-center justify-center gap-0.5 text-[13px] font-semibold',
        current ? 'text-act' : 'text-ink-3 hover:text-ink',
      )}
    >
      {scan ? (
        <span
          className={cn(
            '-mt-6 grid size-16 place-items-center rounded-full bg-signal text-on-signal shadow-pop ring-4 ring-ground',
            current && 'ring-act-tint',
          )}
        >
          <Icon aria-hidden className="size-7" />
        </span>
      ) : (
        <Icon aria-hidden className="size-6" />
      )}
      {label}
    </Link>
  );
}

/** Bottom bar: Hoy, Pasajeros, Escanear and Incidencia of the current trip (docs/DESIGN.md §6.1). */
function BottomNav() {
  const pathname = usePathname();
  const trips = useDriverTrips();
  const today = dateInBuenosAires();
  const fromPath = TRIP_PATH.exec(pathname)?.[1];
  const tripId =
    fromPath ?? (trips.data?.find((t) => t.serviceDate === today) ?? trips.data?.[0])?.id ?? null;
  const base = tripId ? `/driver/viajes/${tripId}` : '/driver';

  return (
    <nav
      aria-label="Conductor"
      style={{ viewTransitionName: 'shell-nav' }}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-paper pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-[480px] items-end">
        <NavItem href="/driver" label="Hoy" icon={House} current={pathname === '/driver'} />
        <NavItem
          href={tripId ? `${base}/pasajeros` : base}
          label="Pasajeros"
          icon={Users}
          current={pathname.endsWith('/pasajeros')}
        />
        <NavItem
          href={tripId ? `${base}/escanear` : base}
          label="Escanear"
          icon={ScanLine}
          scan
          current={pathname.endsWith('/escanear')}
        />
        <NavItem
          href={tripId ? `${base}/incidencia` : base}
          label="Incidencia"
          icon={TriangleAlert}
          current={pathname.endsWith('/incidencia')}
        />
      </div>
    </nav>
  );
}

/** `/driver` shell: a 480 px column and the bottom bar, for drivers only. */
export function DriverShell({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  if (status !== 'authenticated' || !user) {
    return (
      <div className="min-h-dvh bg-ground">
        <div className="mx-auto w-full max-w-[480px]">
          <DriverSkeleton />
        </div>
      </div>
    );
  }
  if (user.role !== 'DRIVER') {
    return (
      <main id="contenido" tabIndex={-1} className="mx-auto max-w-[480px] px-4">
        <Forbidden role={user.role} home={homeFor(user)} />
      </main>
    );
  }

  return (
    <OfflineProvider>
      <div className="min-h-dvh bg-ground">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:bg-signal focus:p-2 focus:text-on-signal"
        >
          Saltar al contenido
        </a>
        <div className="mx-auto w-full max-w-[480px] pb-[calc(84px+env(safe-area-inset-bottom))]">
          <PageTransition>{children}</PageTransition>
        </div>
        <BottomNav />
      </div>
    </OfflineProvider>
  );
}
