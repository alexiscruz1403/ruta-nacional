'use client';

import { useEffect } from 'react';

/**
 * Registers public/sw.js, which keeps the driver app and the ticket to board available without
 * signal. Only in production builds: in development it would cache chunks that change on every
 * edit.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
