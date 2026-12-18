import type { Metadata, Viewport } from 'next';
import { type ReactNode } from 'react';
import { DriverShell } from '@/features/driver/driver-shell';

export const metadata: Metadata = { title: { default: 'Conductor', template: '%s | Conductor' } };

/** The bottom bar respects the safe area of phones with a notch. */
export const viewport: Viewport = { viewportFit: 'cover' };

export default function DriverLayout({ children }: { children: ReactNode }) {
  return <DriverShell>{children}</DriverShell>;
}
