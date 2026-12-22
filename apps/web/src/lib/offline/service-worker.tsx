'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
// Loaded with every layout so the install prompt is caught as soon as the browser fires it.
import './install';
import { useOnline } from './online';

const supported = () => process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator;

/** Asks the service worker to keep these pages; it skips the ones that need signal. */
export function savePages(paths: string[]): void {
  if (!paths.length || !supported()) return;
  void navigator.serviceWorker.ready.then((registration) =>
    registration.active?.postMessage({ type: 'save-pages', paths }),
  );
}

/**
 * Registers public/sw.js, which opens the pages already seen without signal and shows
 * public/offline.html on the others. Only in production builds: in development it would cache
 * chunks that change on every edit.
 */
export function ServiceWorker() {
  const pathname = usePathname();
  const online = useOnline();

  useEffect(() => {
    if (!supported()) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (online) savePages([pathname]);
  }, [pathname, online]);
  return null;
}
