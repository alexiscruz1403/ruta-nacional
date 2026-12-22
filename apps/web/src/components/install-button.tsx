'use client';

import { Download } from 'lucide-react';
import { useInstall } from '@/lib/offline/install';
import { type InstallApp } from '@/lib/offline/install-apps';
import { cn } from '@/lib/utils';

/** Installs the app at any time, also after the banner was closed with "Ahora no". */
export function InstallButton({
  app,
  iconOnly = false,
  className,
}: {
  app: InstallApp;
  iconOnly?: boolean;
  className?: string;
}) {
  const install = useInstall(app);
  if (install.mode !== 'prompt') return null;
  return (
    <button
      type="button"
      aria-label={iconOnly ? 'Instalar la app' : undefined}
      title={iconOnly ? 'Instalar la app' : undefined}
      onClick={() => void install.install()}
      className={cn(
        'rounded-md',
        iconOnly ? 'grid shrink-0 place-items-center' : 'inline-flex items-center gap-2',
        className,
      )}
    >
      <Download aria-hidden className={iconOnly ? 'size-6' : 'size-[18px]'} />
      {iconOnly ? null : 'Instalar la app'}
    </button>
  );
}
