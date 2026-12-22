'use client';

import { InstallBanner } from '@/components/install-banner';
import { useAuth } from '@/features/auth/auth-provider';

/** The public app, offered to visitors and customers: staff have the app of their role. */
export function PublicInstallBanner({ className }: { className?: string }) {
  const { status, user } = useAuth();
  if (status === 'loading' || (user && user.role !== 'CUSTOMER')) return null;
  return <InstallBanner app="public" className={className} />;
}
