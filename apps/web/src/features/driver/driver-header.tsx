'use client';

import { ArrowLeft, LogOut } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type ReactNode } from 'react';
import { ThemeToggle } from '@/components/theme-toggle';
import { useAuth } from '@/features/auth/auth-provider';
import { OfflineStrip } from './offline-provider';

/** Sticky shell header of the driver app: back, title and sign out (docs/DESIGN.md §6.1). */
export function DriverHeader({
  title,
  sub,
  back,
  children,
}: {
  title: string;
  sub?: string;
  back?: string;
  children?: ReactNode;
}) {
  const { logout } = useAuth();
  const router = useRouter();
  return (
    <header className="sticky top-0 z-20 bg-shell px-2 text-on-shell">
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
        <ThemeToggle className="size-12" />
        <button
          type="button"
          aria-label="Salir"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
          className="grid size-12 shrink-0 place-items-center rounded-md text-on-shell-2 hover:bg-on-shell/10 hover:text-on-shell"
        >
          <LogOut aria-hidden className="size-6" />
        </button>
      </div>
      {children}
      <OfflineStrip />
    </header>
  );
}
