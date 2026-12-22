import { type ReactNode } from 'react';
import { ConnectionBanner } from '@/components/connection-banner';
import { PageTransition } from '@/components/page-transition';
import { Brand } from '@/components/brand';

/** Shell panel with the motto on the left, 400 px form on the right (docs/DESIGN.md §6.1). */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <ConnectionBanner className="top-0 z-30" />
      <div className="grid flex-1 lg:grid-cols-[minmax(360px,5fr)_7fr]">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:absolute focus:m-2 focus:bg-signal focus:p-2 focus:text-on-signal"
        >
          Saltar al contenido
        </a>
        <aside className="flex flex-col justify-between gap-10 bg-shell p-6 text-on-shell lg:p-10">
          <Brand />
          <div className="hidden lg:block">
            <p className="font-display text-[clamp(30px,4.4vw,46px)] font-bold uppercase leading-none">
              Tu asiento, de parada a parada
            </p>
            <div aria-hidden className="mt-8 flex max-w-sm items-center">
              <span className="size-3.5 rounded-full border-2 border-on-shell" />
              <span className="h-1 flex-1 bg-signal" />
              <span className="size-2.5 rounded-full bg-on-shell-2" />
              <span className="h-0.5 flex-1 bg-on-shell-2" />
              <span className="size-3.5 rounded-full border-2 border-on-shell-2" />
            </div>
          </div>
          <p className="hidden text-[13px] text-on-shell-2 lg:block">
            Pasajes de colectivo de media y larga distancia.
          </p>
        </aside>
        <main
          id="contenido"
          tabIndex={-1}
          className="flex items-start justify-center px-4 py-10 sm:px-6 lg:items-center"
        >
          <PageTransition className="w-full max-w-[400px]">{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
