/*
 * Service worker of the installable apps (docs/SPEC.md, Etapa 9).
 * Written by hand: no build plugin, so it works with Next 16 and Turbopack.
 *
 * - /_next/static (hashed chunks, CSS and fonts) and /icons: cache first.
 * - The pages that open without signal (DOCUMENTS): network first, the last copy otherwise. They
 *   hold no personal data: each page asks the API for its own.
 * - Moving inside the app never asks for the HTML of a page, so the app sends "save-pages" with
 *   the ones it shows. Without signal Next fails to get the next screen, falls back to a full
 *   load, and gets that copy.
 * - The RSC payloads of /driver and of the ticket to board: network first too.
 * - Any other page always comes from the network; without signal, /offline.html says so.
 * - The API is never cached here: the app keeps its own data in IndexedDB.
 */
const VERSION = 'v1';
const STATIC_CACHE = `boleteria-static-${VERSION}`;
const PAGES_CACHE = `boleteria-pages-${VERSION}`;
/** HTML by path, without its query: the pages read it from the address bar. */
const DOCUMENTS_CACHE = `boleteria-documents-${VERSION}`;
const MAX_DOCUMENTS = 100;

const TICKET = /^\/compra\/[^/]+\/boletos\/[^/]+\/?$/;
const OFFLINE_PAGES = [/^\/driver(\/|$)/, TICKET];
const DOCUMENTS = [
  ...OFFLINE_PAGES,
  /^\/$/,
  /^\/cuenta(\/|$)/,
  /^\/compra\/[^/]+\/?$/,
  /^\/admin(\/|$)/,
];

const OFFLINE_FALLBACK = '/offline.html';
const isDocument = (pathname) => DOCUMENTS.some((re) => re.test(pathname));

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
      const keep = [STATIC_CACHE, PAGES_CACHE, DOCUMENTS_CACHE];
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

/** Saves a page, and drops the oldest ones past the limit (never a ticket to board). */
async function putDocument(pathname, res) {
  const cache = await caches.open(DOCUMENTS_CACHE);
  // put() swaps the copy in one step and moves it last in keys(). Deleting it first would leave a
  // moment without any, and losing the signal right then would open /offline.html instead.
  await cache.put(pathname, res);
  const old = (await cache.keys()).filter((r) => !TICKET.test(new URL(r.url).pathname));
  await Promise.all(old.slice(0, -MAX_DOCUMENTS).map((r) => cache.delete(r)));
}

async function documentFirst(event, pathname) {
  const { request } = event;
  try {
    const res = await fetch(request);
    // With a query (the signed link of an email) it is not the page of that path for anyone.
    if (res.ok && !new URL(request.url).search) {
      event.waitUntil(putDocument(pathname, res.clone()));
    }
    return res;
  } catch (error) {
    const hit =
      (await (await caches.open(DOCUMENTS_CACHE)).match(pathname, { ignoreVary: true })) ??
      (await (await caches.open(PAGES_CACHE)).match(request, { ignoreVary: true }));
    return hit ?? offlineFallback(request, error);
  }
}

/** Fetches and saves a page with the scripts and styles it needs. */
async function savePage(pathname) {
  const res = await fetch(pathname, { headers: { Accept: 'text/html' } });
  // Redirected: the session ended and this is the login.
  if (!res.ok || res.redirected) return;
  const html = await res.clone().text();
  await putDocument(pathname, res);
  const assets = new Set(html.match(/\/_next\/static\/[\w\-./~%()[\]]+\.(?:js|css|woff2)/g));
  await Promise.all(
    [...assets].map((path) => cacheFirst(new Request(path)).catch(() => undefined)),
  );
}

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'save-pages') return;
  const paths = event.data.paths.filter((path) => isDocument(path));
  event.waitUntil(Promise.all(paths.map((path) => savePage(path).catch(() => undefined))));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(cacheFirst(request));
    return;
  }
  if (request.mode === 'navigate' && isDocument(url.pathname)) {
    event.respondWith(documentFirst(event, url.pathname));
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
