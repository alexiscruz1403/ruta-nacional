import type { Metadata, Viewport } from 'next';
import { type ReactNode } from 'react';
import { InstallHead } from '@/components/install-head';
import { DriverShell } from '@/features/driver/driver-shell';
import { ServiceWorker } from '@/lib/offline/service-worker';

export const metadata: Metadata = {
  title: { default: 'Conductor', template: '%s | Conductor' },
};

/** The bottom bar respects the safe area of phones with a notch. */
export const viewport: Viewport = { viewportFit: 'cover' };

export default function DriverLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Installable app, usable without signal (public/sw.js). */}
      <InstallHead app="driver" />
      <ServiceWorker />
      <DriverShell>{children}</DriverShell>
    </>
  );
}
