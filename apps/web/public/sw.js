/*
 * Service worker of the installable apps (docs/SPEC.md, Etapa 9).
 * Written by hand: no build plugin, so it works with Next 16 and Turbopack.
 *
 * - /_next/static (hashed chunks, CSS and fonts) and /icons: cache first.
 * - Pages of /driver and /compra/:code/boletos/:ticket, and their RSC payloads: network first,
 *   the last copy when there is no signal.
 * - Any other page always comes from the network; without signal, /offline.html says so.
 * - The API is never cached here: the app keeps its own data in IndexedDB.
 */
const VERSION = 'v1';
const STATIC_CACHE = `boleteria-static-${VERSION}`;
const PAGES_CACHE = `boleteria-pages-${VERSION}`;
const OFFLINE_PAGES = [/^\/driver(\/|$)/, /^\/compra\/[^/]+\/boletos\/[^/]+\/?$/];

const OFFLINE_FALLBACK = '/offline.html';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      await cache.add(new Request(OFFLINE_FALLBACK, { cache: 'reload' }));
      await self.skipWaiting();
    })(),
  );
});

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

/** The "no signal" page for navigations; anything else keeps failing as usual. */
async function offlineFallback(request, error) {
  const page = request.mode === 'navigate' ? await caches.match(OFFLINE_FALLBACK) : undefined;
  if (page) return page;
  throw error;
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
    return offlineFallback(request, error);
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
    return;
  }
  if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(request).catch((error) => offlineFallback(request, error)));
  }
});
