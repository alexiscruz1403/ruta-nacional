import { SESSION_COOKIE } from '@boleteria/shared';
import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { type ReactNode } from 'react';
import { InstallHead } from '@/components/install-head';
import { AdminShell } from '@/features/admin/admin-shell';
import { installAppFor } from '@/lib/offline/install-apps';
import { ServiceWorker } from '@/lib/offline/service-worker';

export const metadata: Metadata = { title: { default: 'Backoffice', template: '%s | Backoffice' } };

/** Each back office role installs its own app; the session cookie holds the role. */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const role = (await cookies()).get(SESSION_COOKIE)?.value;
  return (
    <>
      <InstallHead app={installAppFor(role)} />
      <ServiceWorker />
      <AdminShell>{children}</AdminShell>
    </>
  );
}
