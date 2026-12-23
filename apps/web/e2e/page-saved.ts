import { type Page, expect } from '@playwright/test';

/** The service worker keeps the page in the background: waits until it is there. */
export async function pageSaved(page: Page, path: string) {
  await expect
    .poll(() =>
      page.evaluate(async (p) => {
        const cache = await caches.open('boleteria-documents-v1');
        return Boolean(await cache.match(p, { ignoreVary: true }));
      }, path),
    )
    .toBe(true);
}
