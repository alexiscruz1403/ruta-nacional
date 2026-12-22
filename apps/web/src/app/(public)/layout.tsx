import { type ReactNode } from 'react';
import { ConnectionBanner } from '@/components/connection-banner';
import { InstallHead } from '@/components/install-head';
import { PageTransition } from '@/components/page-transition';
import { PublicFooter } from '@/features/public/public-footer';
import { PublicHeader } from '@/features/public/public-header';
import { ServiceWorker } from '@/lib/offline/service-worker';

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <InstallHead app="public" />
      <ServiceWorker />
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:bg-signal focus:p-2 focus:text-on-signal"
      >
        Saltar al contenido
      </a>
      <PublicHeader />
      <ConnectionBanner className="top-[var(--shell-h)] z-30" />
      <main id="contenido" tabIndex={-1} className="flex flex-1 flex-col">
        <PageTransition className="flex flex-1 flex-col">{children}</PageTransition>
      </main>
      <PublicFooter />
    </div>
  );
}
