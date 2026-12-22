'use client';

import { Share, Smartphone } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { useInstall } from '@/lib/offline/install';
import { INSTALL_APPS, type InstallApp } from '@/lib/offline/install-apps';
import { cn } from '@/lib/utils';

/**
 * Offers to install an app from the page itself. With Chromium it opens the browser's own
 * dialog; Safari on iPhone has no such dialog, so it explains the two taps instead. Hidden once
 * installed, where the browser cannot install it, and for a week after "Ahora no".
 */
export function InstallBanner({ app, className }: { app: InstallApp; className?: string }) {
  const install = useInstall(app);
  const titleId = useId();
  if (install.dismissed || (install.mode !== 'prompt' && install.mode !== 'ios')) return null;
  const { heading, benefit } = INSTALL_APPS[app];
  const prompt = install.mode === 'prompt';

  return (
    <div className={cn('@container', className)}>
      <section
        aria-labelledby={titleId}
        data-testid="install-banner"
        className="flex flex-col gap-4 rounded-xl border border-rule bg-paper p-4 @2xl:flex-row @2xl:items-center @2xl:justify-between"
      >
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-shell text-on-shell">
            <Smartphone aria-hidden className="size-6" />
          </span>
          <div className="min-w-0">
            <h2 id={titleId} className="text-[18px] font-bold">
              {heading}
            </h2>
            {prompt ? (
              <p className="text-ink-2">{benefit}</p>
            ) : (
              <p className="text-ink-2">
                En Safari, tocá <Share aria-hidden className="inline size-[18px] align-[-3px]" />{' '}
                <strong className="text-ink">Compartir</strong> y después{' '}
                <strong className="text-ink">Agregar a inicio</strong>. {benefit}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 gap-3">
          {prompt ? (
            // Secondary: each screen keeps its one primary button.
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
            variant={prompt ? 'quiet' : 'line'}
            className="flex-1"
            onClick={install.dismiss}
          >
            {prompt ? 'Ahora no' : 'Entendido'}
          </Button>
        </div>
      </section>
    </div>
  );
}
