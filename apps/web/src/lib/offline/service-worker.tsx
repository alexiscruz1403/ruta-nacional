'use client';

import { useEffect } from 'react';
// Loaded with every layout so the install prompt is caught as soon as the browser fires it.
import './install';

/**
 * Registers public/sw.js, which keeps the driver app and the ticket to board available without
 * signal, and shows public/offline.html on the other pages. Only in production builds: in development it would cache chunks that change on every
 * edit.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => undefined);
  }, []);
  return null;
}
