/*
 * Service worker of the driver app and the ticket to board (docs/SPEC.md, Etapa 9).
 * Written by hand: no build plugin, so it works with Next 16 and Turbopack.
 *
 * - /_next/static (hashed chunks, CSS and fonts) and /icons: cache first.
 * - Pages of /driver and /compra/:code/boletos/:ticket, and their RSC payloads: network first,
 *   the last copy when there is no signal.
 * - The API is never cached here: the app keeps its own data in IndexedDB.
 */
const VERSION = 'v1';
const STATIC_CACHE = `boleteria-static-${VERSION}`;
const PAGES_CACHE = `boleteria-pages-${VERSION}`;
const OFFLINE_PAGES = [/^\/driver(\/|$)/, /^\/compra\/[^/]+\/boletos\/[^/]+\/?$/];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = [STATIC_CACHE, PAGES_CACHE];
      for (const key of await caches.keys()) {
        if (key.startsWith('boleteria-') && !keep.includes(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

async function networkFirst(request) {
  const cache = await caches.open(PAGES_CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request, res.clone());
    return res;
  } catch (error) {
    const hit = await cache.match(request, { ignoreVary: true });
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (OFFLINE_PAGES.some((re) => re.test(url.pathname))) {
    event.respondWith(networkFirst(request));
  }
});
