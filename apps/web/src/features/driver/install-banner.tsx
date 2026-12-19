'use client';

import { Share, Smartphone } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { useInstall } from '@/lib/offline/install';

/**
 * Offers to install the driver app from the page itself. With Chromium it opens the browser's
 * own dialog; Safari on iPhone has no such dialog, so it explains the two taps instead. Hidden
 * once installed, where the browser cannot install it, and for a week after "Ahora no".
 */
export function InstallBanner() {
  const install = useInstall();
  const titleId = useId();
  if (install.dismissed || (install.mode !== 'prompt' && install.mode !== 'ios')) return null;

  return (
    <section
      aria-labelledby={titleId}
      data-testid="install-banner"
      className="flex flex-col gap-4 rounded-xl border border-rule bg-paper p-4"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-shell text-on-shell">
          <Smartphone aria-hidden className="size-6" />
        </span>
        <div className="min-w-0">
          <h2 id={titleId} className="text-[18px] font-bold">
            Instalá la app del conductor
          </h2>
          {install.mode === 'prompt' ? (
            <p className="text-ink-2">
              Se abre a pantalla completa desde el inicio del teléfono y funciona sin señal.
            </p>
          ) : (
            <p className="text-ink-2">
              En Safari, tocá <Share aria-hidden className="inline size-[18px] align-[-3px]" />{' '}
              <strong className="text-ink">Compartir</strong> y después{' '}
              <strong className="text-ink">Agregar a inicio</strong>. Se abre a pantalla completa y
              funciona sin señal.
            </p>
          )}
        </div>
      </div>
      <div className="flex gap-3">
        {install.mode === 'prompt' ? (
          // The trip below keeps the one primary button of the screen.
          <Button
            size="lg"
            variant="line"
            className="flex-1"
            onClick={() => void install.install()}
          >
            Instalar
          </Button>
        ) : null}
        <Button
          size="lg"
          variant={install.mode === 'prompt' ? 'quiet' : 'line'}
          className={install.mode === 'prompt' ? 'flex-1' : 'w-full'}
          onClick={install.dismiss}
        >
          {install.mode === 'prompt' ? 'Ahora no' : 'Entendido'}
        </Button>
      </div>
    </section>
  );
}
