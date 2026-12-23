import { type APIRequestContext, type Page, expect, test } from '@playwright/test';
import { type Paginated, type PurchaseDetail, type PurchaseListItem } from '@boleteria/shared';
import { offerInstall } from './install-prompt';
import { pageSaved } from './page-saved';

/** Demo users from the seed (apps/api/prisma/seed.ts). */
const PASSWORD = 'demo1234';
const API = '/api/v1';

async function login(page: Page, email: string, url: RegExp, next = '') {
  await page.goto(`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(url);
}

/** A ticket of the demo customer that still shows its QR. */
async function customerTicket(request: APIRequestContext) {
  const res = await request.post(`${API}/auth/login`, {
    data: { email: 'cliente@demo.com', password: PASSWORD },
  });
  const auth = {
    headers: {
      Authorization: `Bearer ${((await res.json()) as { accessToken: string }).accessToken}`,
    },
  };
  const list = (await (
    await request.get(`${API}/me/purchases?limit=50`, auth)
  ).json()) as Paginated<PurchaseListItem>;
  for (const item of list.data.filter((p) => p.status === 'PAID')) {
    const purchase = (await (
      await request.get(`${API}/purchases/${item.code}`, auth)
    ).json()) as PurchaseDetail;
    const ticket = purchase.tickets.find((t) => t.qr);
    if (ticket) return { code: purchase.code, ticket: ticket.code };
  }
  throw new Error('The demo customer has no ticket with a QR: run the seed again.');
}

test('the ticket to board opens without signal once it was seen', async ({
  page,
  context,
  request,
}) => {
  const { code, ticket } = await customerTicket(request);
  await login(page, 'cliente@demo.com', /\/cuenta$/, '/cuenta');

  const qr = page.getByRole('img', { name: `Código QR del boleto ${ticket}` });
  await page.goto(`/compra/${code}/boletos/${ticket}`);
  await expect(qr).toBeVisible();
  // Once the service worker controls the page, the next visit leaves it in its cache.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect(qr).toBeVisible();
  await pageSaved(page, `/compra/${code}/boletos/${ticket}`);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(page.getByText(/Este es el boleto guardado el/)).toBeVisible();
  await expect(qr).toBeVisible();
  await context.setOffline(false);
});

test('saving a page again never leaves it without a copy', async ({ page, request }) => {
  const { code, ticket } = await customerTicket(request);
  const path = `/compra/${code}/boletos/${ticket}`;
  await login(page, 'cliente@demo.com', /\/cuenta$/, '/cuenta');
  await page.goto(path);
  await pageSaved(page, path);

  // The signal may go at any moment, also while the service worker replaces the copy.
  const missing = await page.evaluate(async (p) => {
    const cache = await caches.open('boleteria-documents-v1');
    const worker = (await navigator.serviceWorker.ready).active!;
    const until = performance.now() + 3_000;
    const saving = setInterval(() => worker.postMessage({ type: 'save-pages', paths: [p] }), 50);
    let misses = 0;
    while (performance.now() < until) {
      if (!(await cache.match(p, { ignoreVary: true }))) misses++;
    }
    clearInterval(saving);
    return misses;
  }, path);
  expect(missing).toBe(0);
});

test('the driver app is installable', async ({ page, request }) => {
  const manifest = await request.get('/driver.webmanifest');
  expect(manifest.ok()).toBe(true);
  expect(await manifest.json()).toMatchObject({
    start_url: '/driver',
    display: 'standalone',
    background_color: '#0a121d',
  });
  for (const icon of ['icon-192.png', 'icon-512.png', 'maskable-512.png']) {
    expect((await request.get(`/icons/${icon}`)).ok()).toBe(true);
  }
  await login(page, 'conductor@demo.com', /\/driver$/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/driver.webmanifest');
});

test.describe('install banner of the driver app', () => {
  const banner = (page: Page) => page.getByTestId('install-banner');
  const headerButton = (page: Page) => page.getByRole('button', { name: 'Instalar la app' });

  test('opens the browser dialog from the page', async ({ page }) => {
    await login(page, 'conductor@demo.com', /\/driver$/);
    await expect(banner(page)).toHaveCount(0);
    await offerInstall(page);
    await expect(banner(page)).toBeVisible();
    await expect(headerButton(page)).toBeVisible();
    await banner(page).getByRole('button', { name: 'Instalar' }).click();
    await expect(banner(page)).toHaveCount(0);
    await expect(headerButton(page)).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { __installPrompted?: boolean }).__installPrompted,
      ),
    ).toBe(true);
  });

  test('"Ahora no" hides the banner but keeps the header button', async ({ page }) => {
    await login(page, 'conductor@demo.com', /\/driver$/);
    await offerInstall(page);
    await banner(page).getByRole('button', { name: 'Ahora no' }).click();
    await expect(banner(page)).toHaveCount(0);
    await expect(headerButton(page)).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await offerInstall(page);
    await expect(headerButton(page)).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
  });

  test('is not offered inside the installed app', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query: string) =>
        query === '(display-mode: standalone)'
          ? ({ ...original(query), matches: true } as MediaQueryList)
          : original(query);
    });
    await login(page, 'conductor@demo.com', /\/driver$/);
    await offerInstall(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await expect(headerButton(page)).toHaveCount(0);
  });

  test.describe('on an iPhone', () => {
    test.use({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      viewport: { width: 390, height: 844 },
    });

    test('explains the two taps', async ({ page }) => {
      await login(page, 'conductor@demo.com', /\/driver$/);
      await expect(banner(page)).toContainText('Agregar a inicio');
      await expect(headerButton(page)).toHaveCount(0);
      await banner(page).getByRole('button', { name: 'Entendido' }).click();
      await expect(banner(page)).toHaveCount(0);
    });
  });
});
