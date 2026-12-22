'use client';

import { isBackofficeRole } from '@boleteria/shared';
import { type LucideIcon, LogOut, Receipt, Ticket, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Brand } from '@/components/brand';
import { ThemeToggle } from '@/components/theme-toggle';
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
  const onAccount = pathname.startsWith('/cuenta') || pathname.startsWith('/compra/');
  const next = encodeURIComponent(pathname);

  return (
    <header
      style={{ viewTransitionName: 'shell-header' }}
      className="sticky top-0 z-40 bg-shell text-on-shell"
    >
      <div className="mx-auto flex h-[var(--shell-h)] max-w-[1280px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
        <Brand compact />
        <nav aria-label="Principal" className="flex">
          <NavLink href="/" icon={Ticket} current={onTickets} className="max-sm:hidden">
            Pasajes
          </NavLink>
          <NavLink href="/cuenta" icon={Receipt} current={onAccount}>
            Mis compras
          </NavLink>
        </nav>
        <div className="ml-auto flex items-center gap-1 text-[15px] sm:gap-2">
          <ThemeToggle />
          {status === 'loading' ? null : user ? (
            <>
              <span className="hidden items-center gap-2 text-on-shell-2 md:inline-flex">
                <UserRound aria-hidden className="size-[18px]" />
                {user.fullName.split(' ')[0]}
              </span>
              {isBackofficeRole(user.role) ? (
                <Link
                  href="/admin"
                  className="rounded-md px-2 py-2 font-semibold hover:bg-on-shell/10 sm:px-3"
                >
                  Backoffice
                </Link>
              ) : user.role === 'DRIVER' ? (
                <Link
                  href="/driver"
                  className="rounded-md px-2 py-2 font-semibold hover:bg-on-shell/10 sm:px-3"
                >
                  Mis viajes
                </Link>
              ) : null}
              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-2 rounded-md px-2 py-2 font-semibold hover:bg-on-shell/10 sm:px-3"
              >
                <LogOut aria-hidden className="size-[18px]" />
                <span className="max-sm:sr-only">Salir</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href={`/login?next=${next}`}
                className="rounded-md px-2 py-2 font-semibold hover:bg-on-shell/10 sm:px-3"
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

function NavLink({
  href,
  icon: Icon,
  current,
  className,
  children,
}: {
  href: string;
  icon: LucideIcon;
  current: boolean;
  className?: string;
  children: string;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'inline-flex h-[var(--shell-h)] items-center gap-2 border-b-[3px] px-2 pt-[3px] font-semibold whitespace-nowrap',
        current ? 'border-signal' : 'border-transparent text-on-shell-2 hover:text-on-shell',
        className,
      )}
    >
      <Icon aria-hidden className="size-[18px]" />
      {children}
    </Link>
  );
}
