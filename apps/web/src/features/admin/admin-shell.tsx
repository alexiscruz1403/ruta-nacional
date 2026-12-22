'use client';

import { ROLE_LABELS, isBackofficeRole } from '@boleteria/shared';
import * as Dialog from '@radix-ui/react-dialog';
import { LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Brand } from '@/components/brand';
import { ConnectionBanner } from '@/components/connection-banner';
import { InstallBanner } from '@/components/install-banner';
import { InstallButton } from '@/components/install-button';
import { PageTransition } from '@/components/page-transition';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { PageSkeleton } from '@/components/ui/skeletons';
import { useAuth } from '@/features/auth/auth-provider';
import { homeFor } from '@/features/auth/redirect';
import { INSTALL_APPS, installAppFor } from '@/lib/offline/install-apps';
import { cn } from '@/lib/utils';
import { Forbidden } from './forbidden';
import { useIncidents } from '@/features/trip-control/trip-control-api';
import { useLeaveGuard } from '@/features/unsaved/unsaved-changes';
import { canOpen, itemForPath, navFor } from './nav';

/** Open incidents, the yellow counter of the rail (docs/DESIGN.md §4, /admin). */
function OpenIncidentsBadge() {
  const query = useIncidents({ status: 'open', limit: 1 }, { refetchInterval: 60_000 });
  const count = query.data?.openCount ?? 0;
  if (!count) return null;
  return (
    <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-signal px-1.5 text-[12px] font-bold text-on-signal tabular">
      {count}
      <span className="sr-only"> abiertas</span>
    </span>
  );
}

function Rail({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const guard = useLeaveGuard();
  const signOut = () => void logout().then(() => router.replace('/login'));
  if (!user) return null;
  const current = itemForPath(pathname);

  return (
    <div className="flex h-full flex-col bg-shell text-on-shell">
      <div className="flex h-[var(--shell-h)] items-center px-5">
        <Brand href="/admin" />
      </div>
      <nav aria-label="Backoffice" className="flex-1 overflow-y-auto px-3 py-4">
        {navFor(user.role).map((group) => (
          <div key={group.label} className="mb-5">
            <p className="mb-1.5 px-3 text-[12px] font-bold tracking-[0.07em] text-on-shell-2 uppercase">
              {group.label}
            </p>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const active = current?.href === item.href;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'flex h-10 items-center rounded-md px-3 text-[15px] transition-colors duration-[var(--dur-1)]',
                        active
                          ? 'bg-on-shell/12 font-semibold'
                          : 'text-on-shell-2 hover:bg-on-shell/8 hover:text-on-shell',
                      )}
                    >
                      <span className="flex h-full flex-1 items-center gap-3">
                        <item.icon aria-hidden className="size-[18px]" />
                        {item.label}
                        {item.badge === 'openIncidents' ? <OpenIncidentsBadge /> : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-on-shell/15 p-4">
        <p className="truncate font-semibold">{user.fullName}</p>
        <p className="text-[13px] text-on-shell-2">{ROLE_LABELS[user.role]}</p>
        <InstallButton
          app={installAppFor(user.role)}
          className="-mx-2 mt-3 h-10 px-2 text-[15px] text-on-shell-2 hover:bg-on-shell/8 hover:text-on-shell"
        />
        <div className="mt-3 -mx-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => guard(signOut)}
            className="inline-flex h-10 items-center gap-2 rounded-md px-2 text-[15px] text-on-shell-2 hover:bg-on-shell/8 hover:text-on-shell"
          >
            <LogOut aria-hidden className="size-[18px]" />
            Salir
          </button>
          <ThemeToggle className="h-10 min-w-10" />
        </div>
      </div>
    </div>
  );
}

/** The rail while the session is restored: the role that decides its items is not known yet. */
function RailBars() {
  return (
    <div aria-hidden className="flex flex-col gap-5">
      <div className="h-6 w-32 rounded-sm bg-on-shell/15" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="h-4 w-40 rounded-sm bg-on-shell/10" />
      ))}
    </div>
  );
}

/** `/admin` shell: 240 px rail, drawer under 1024 px, role checks before rendering a page. */
export function AdminShell({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    // Stale session cookie: the refresh failed, back to the login.
    if (status === 'anonymous') router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [status, pathname, router]);

  if (status !== 'authenticated' || !user) {
    return (
      <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
        <div className="hidden h-dvh bg-shell p-5 lg:block">
          <RailBars />
        </div>
        <div className="h-[var(--shell-h)] bg-shell lg:hidden" />
        <div className="mx-auto w-full max-w-[1360px] min-w-0 px-4 py-6 sm:px-6 sm:py-8">
          <PageSkeleton />
        </div>
      </div>
    );
  }

  const allowed = isBackofficeRole(user.role) && canOpen(user.role, pathname);
  const home = homeFor(user);
  const app = installAppFor(user.role);
  // Only where the role lands, not on every screen.
  const offersInstall = allowed && (pathname === '/admin' || pathname === INSTALL_APPS[app].start);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-signal focus:p-2 focus:text-on-signal"
      >
        Saltar al contenido
      </a>
      {isBackofficeRole(user.role) ? (
        <>
          <aside className="sticky top-0 hidden h-dvh lg:block">
            <Rail />
          </aside>
          <header
            style={{ viewTransitionName: 'shell-header' }}
            className="sticky top-0 z-30 flex h-[var(--shell-h)] items-center gap-3 bg-shell px-4 text-on-shell lg:hidden"
          >
            <Dialog.Root open={drawer} onOpenChange={setDrawer}>
              <Dialog.Trigger asChild>
                <Button
                  variant="quiet"
                  size="icon"
                  aria-label="Abrir el menú"
                  className="text-on-shell hover:bg-on-shell/10 hover:text-on-shell"
                >
                  <Menu aria-hidden />
                </Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-40 bg-[var(--scrim)] motion-fade" />
                <Dialog.Content className="fixed inset-y-0 left-0 z-50 w-[280px] shadow-pop motion-panel-left">
                  <Dialog.Title className="sr-only">Menú del backoffice</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Secciones disponibles para tu rol
                  </Dialog.Description>
                  <Dialog.Close asChild>
                    <Button
                      variant="quiet"
                      size="icon"
                      aria-label="Cerrar el menú"
                      className="absolute top-2.5 right-2 z-10 text-on-shell hover:bg-on-shell/10 hover:text-on-shell"
                    >
                      <X aria-hidden />
                    </Button>
                  </Dialog.Close>
                  <Rail onNavigate={() => setDrawer(false)} />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
            <Brand href="/admin" />
          </header>
        </>
      ) : null}
      <div className="min-w-0">
        <ConnectionBanner className="top-[var(--shell-h)] z-20 lg:top-0" />
        <main
          id="contenido"
          tabIndex={-1}
          className="mx-auto w-full max-w-[1360px] min-w-0 px-4 py-6 sm:px-6 sm:py-8"
        >
          {offersInstall ? <InstallBanner app={app} className="mb-6" /> : null}
          <PageTransition>
            {allowed ? children : <Forbidden role={user.role} home={home} />}
          </PageTransition>
        </main>
      </div>
    </div>
  );
}
