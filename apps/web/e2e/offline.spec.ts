import { type APIRequestContext, type Page, expect, test } from '@playwright/test';
import { type Paginated, type PurchaseDetail, type PurchaseListItem } from '@boleteria/shared';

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

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(page.getByText(/Este es el boleto guardado el/)).toBeVisible();
  await expect(qr).toBeVisible();
  await context.setOffline(false);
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
