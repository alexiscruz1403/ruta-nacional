'use client';

import { isBackofficeRole } from '@boleteria/shared';
import { LogOut, Ticket, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Brand } from '@/components/brand';
import { useAuth } from '@/features/auth/auth-provider';
import { cn } from '@/lib/utils';

/**
 * Public shell (docs/DESIGN.md §3.2): sticky shell bar with the logo, navigation with a
 * yellow underline on the current page and the session on the right.
 */
export function PublicHeader() {
  const pathname = usePathname();
  const { status, user, logout } = useAuth();
  const onTickets =
    pathname === '/' ||
    pathname.startsWith('/buscar') ||
    pathname.startsWith('/viaje') ||
    pathname.startsWith('/checkout');
  const next = encodeURIComponent(pathname);

  return (
    <header className="sticky top-0 z-40 bg-shell text-on-shell">
      <div className="mx-auto flex h-[var(--shell-h)] max-w-[1280px] items-center gap-6 px-4 sm:px-6">
        <Brand />
        <nav aria-label="Principal" className="hidden sm:block">
          <Link
            href="/"
            aria-current={onTickets ? 'page' : undefined}
            className={cn(
              'inline-flex h-[var(--shell-h)] items-center gap-2 border-b-[3px] px-1 pt-[3px] font-semibold',
              onTickets
                ? 'border-signal'
                : 'border-transparent text-on-shell-2 hover:text-on-shell',
            )}
          >
            <Ticket aria-hidden className="size-[18px]" />
            Pasajes
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 text-[15px]">
          {status === 'loading' ? null : user ? (
            <>
              <span className="hidden items-center gap-2 text-on-shell-2 md:inline-flex">
                <UserRound aria-hidden className="size-[18px]" />
                {user.fullName.split(' ')[0]}
              </span>
              {isBackofficeRole(user.role) ? (
                <Link
                  href="/admin"
                  className="rounded-md px-3 py-2 font-semibold hover:bg-on-shell/10"
                >
                  Backoffice
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 rounded-md px-3 py-2 font-semibold hover:bg-on-shell/10"
              >
                <LogOut aria-hidden className="size-[18px]" />
                Salir
              </button>
            </>
          ) : (
            <>
              <Link
                href={`/login?next=${next}`}
                className="rounded-md px-3 py-2 font-semibold hover:bg-on-shell/10"
              >
                Ingresar
              </Link>
              <Link
                href="/registro"
                className="hidden rounded-md border border-on-shell-2 px-3 py-2 font-semibold hover:border-on-shell sm:inline-block"
              >
                Crear cuenta
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
