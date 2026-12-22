'use client';

import { ArrowLeft, Download, LogOut, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/features/auth/auth-provider';
import { formatTime } from '@/lib/format';
import { useOnline } from '@/lib/offline/online';
import { cn } from '@/lib/utils';
import { useRefresh } from '@/components/ui/refresh-button';
import { type QueryKey } from '@tanstack/react-query';
import { useInstall } from '@/lib/offline/install';
import { useLeaveGuard } from '@/features/unsaved/unsaved-changes';
import { OfflineStrip } from './offline-provider';

/** Under the title: the bar has no room for one more 48 px button on a phone. */
function RefreshRow({ keys }: { keys: QueryKey[] }) {
  const { refresh, refreshing, updatedAt } = useRefresh(keys);
  const online = useOnline();
  return (
    <div className="-mt-1 flex items-center justify-between gap-3 pb-1 pl-3 text-[14px] text-on-shell-2">
      <span className="tabular">
        {updatedAt ? `Actualizado ${formatTime(new Date(updatedAt).toISOString())}` : null}
      </span>
      <button
        type="button"
        disabled={!online}
        aria-busy={refreshing}
        onClick={refresh}
        className="inline-flex h-11 items-center gap-2 rounded-md px-3 font-semibold text-on-shell enabled:hover:bg-on-shell/10 disabled:opacity-50"
      >
        <RefreshCw aria-hidden className={cn('size-[18px]', refreshing && 'animate-spin')} />
        Actualizar
      </button>
    </div>
  );
}

/** Sticky shell header of the driver app: back, title and sign out (docs/DESIGN.md §6.1). */
export function DriverHeader({
  title,
  sub,
  back,
  refresh,
  children,
}: {
  title: string;
  sub?: string;
  back?: string;
  /** Queries of the screen, for "Actualizar". */
  refresh?: QueryKey[];
  children?: ReactNode;
}) {
  const { logout } = useAuth();
  const router = useRouter();
  const guard = useLeaveGuard();
  const signOut = () => void logout().then(() => router.replace('/login'));
  const install = useInstall();
  return (
    <header
      style={{ viewTransitionName: 'shell-header' }}
      className="sticky top-0 z-20 bg-shell px-2 text-on-shell"
    >
      <div className="flex min-h-[var(--shell-h)] items-center gap-1">
        {back ? (
          <Link
            href={back}
            aria-label="Volver"
            className="grid size-12 shrink-0 place-items-center rounded-md hover:bg-on-shell/10"
          >
            <ArrowLeft aria-hidden className="size-6" />
          </Link>
        ) : (
          <span className="w-2" />
        )}
        <div className="min-w-0 flex-1 py-2">
          <h1 className="truncate font-display text-[22px] leading-tight font-bold uppercase">
            {title}
          </h1>
          {sub ? <p className="truncate text-[14px] text-on-shell-2">{sub}</p> : null}
        </div>
        {install.mode === 'prompt' ? (
          // Always at hand, also after the banner was closed with "Ahora no".
          <button
            type="button"
            aria-label="Instalar la app"
            title="Instalar la app"
            onClick={() => void install.install()}
            className="grid size-12 shrink-0 place-items-center rounded-md text-on-shell-2 hover:bg-on-shell/10 hover:text-on-shell"
          >
            <Download aria-hidden className="size-6" />
          </button>
        ) : null}
        <ThemeToggle className="size-12" />
        <button
          type="button"
          aria-label="Salir"
          onClick={() => guard(signOut)}
          className="grid size-12 shrink-0 place-items-center rounded-md text-on-shell-2 hover:bg-on-shell/10 hover:text-on-shell"
        >
          <LogOut aria-hidden className="size-6" />
        </button>
      </div>
      {refresh ? <RefreshRow keys={refresh} /> : null}
      {children}
      <OfflineStrip />
    </header>
  );
}
