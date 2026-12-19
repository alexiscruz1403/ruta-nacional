import type { Metadata, Viewport } from 'next';
import { type ReactNode } from 'react';
import { DriverShell } from '@/features/driver/driver-shell';
import { ServiceWorker } from '@/lib/offline/service-worker';

export const metadata: Metadata = {
  title: { default: 'Conductor', template: '%s | Conductor' },
  // Installable app (public/driver.webmanifest), usable without signal (public/sw.js).
  manifest: '/driver.webmanifest',
  appleWebApp: { capable: true, title: 'Conductor', statusBarStyle: 'black-translucent' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

/** The bottom bar respects the safe area of phones with a notch. */
export const viewport: Viewport = { viewportFit: 'cover' };

export default function DriverLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ServiceWorker />
      <DriverShell>{children}</DriverShell>
    </>
  );
}
