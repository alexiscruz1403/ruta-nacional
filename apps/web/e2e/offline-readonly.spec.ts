import { DEMO_PASSWORD, type Paginated, type PurchaseListItem } from '@boleteria/shared';
import AxeBuilder from '@axe-core/playwright';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

/**
 * The public site and the back office without signal: read only, with what was already seen.
 * The driver app, which also queues its actions, is in e2e/driver.spec.ts.
 */

const banner = (page: Page) => page.getByTestId('connection-banner');
const rail = (page: Page) => page.getByRole('navigation', { name: 'Backoffice' });

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

async function apiToken(request: APIRequestContext, email: string) {
  const res = await request.post('/api/v1/auth/login', {
    data: { email, password: DEMO_PASSWORD },
  });
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function branches(request: APIRequestContext, token: string, name: string) {
  const res = await request.get(`/api/v1/branches?limit=100&q=${encodeURIComponent(name)}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return ((await res.json()) as Paginated<{ name: string }>).data.filter((b) => b.name === name);
}

/** The service worker keeps the page in the background: waits until it is there. */
async function pageSaved(page: Page, path: string) {
  await expect
    .poll(() =>
      page.evaluate(async (p) => {
        const cache = await caches.open('boleteria-documents-v1');
        return Boolean(await cache.match(p, { ignoreVary: true }));
      }, path),
    )
    .toBe(true);
}

/** React Query writes its copy at most once a second. */
async function querySaved(page: Page, text: string) {
  await expect
    .poll(() =>
      page.evaluate(
        (t) =>
          new Promise<boolean>((resolve) => {
            const open = indexedDB.open('boleteria-queries');
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const db = open.result;
              if (!db.objectStoreNames.contains('kv')) return resolve(false);
              const get = db.transaction('kv').objectStore('kv').get('saved');
              get.onsuccess = () => resolve(String(get.result ?? '').includes(t));
              get.onerror = () => resolve(false);
            };
          }),
        text,
      ),
    )
    .toBe(true);
}

test('the back office shows what was seen, also after reloading', async ({ page, context }) => {
  await login(page, 'admin@demo.com', '/admin');
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await expect(page).toHaveURL(/\/admin\/sucursales$/);
  const row = page.locator('tbody tr').first();
  await expect(row).toBeVisible();
  const text = (await row.locator('td').first().innerText()).split('\n')[0]!;
  await pageSaved(page, '/admin/sucursales');
  await querySaved(page, text);

  await context.setOffline(true);
  await expect(banner(page)).toContainText('Sin conexión.');
  await expect(row).toContainText(text);
  await expect(page.getByRole('button', { name: 'Actualizar' })).toBeDisabled();

  await page.reload();
  await expect(banner(page)).toContainText('Sin conexión.');
  await expect(row).toContainText(text);

  // A screen nobody opened: it says so instead of loading forever.
  await rail(page).getByRole('link', { name: 'Terminales' }).click();
  await expect(page.getByRole('heading', { name: 'Sin conexión' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('heading', { level: 1, name: 'Terminales' })).toBeVisible();
  await expect(page.locator('tbody tr').first()).toBeVisible();
});

test('changes are blocked and never sent later by themselves', async ({
  page,
  context,
  request,
}) => {
  const token = await apiToken(request, 'admin@demo.com');
  const name = `Sucursal sin señal ${Date.now()}`;
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await page.getByRole('button', { name: 'Nueva sucursal' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Nombre').fill(name);

  await context.setOffline(true);
  const save = form.locator('button[type="submit"]');
  await expect(save).toBeDisabled();
  await form.getByLabel('Nombre').press('Enter');

  await context.setOffline(false);
  await expect(save).toBeEnabled();
  await expect(banner(page)).toBeHidden();
  await expect(form.getByLabel('Nombre')).toHaveValue(name);
  expect(await branches(request, token, name)).toHaveLength(0);
});

test('what changed meanwhile arrives when the connection is back', async ({
  page,
  context,
  playwright,
  baseURL,
}) => {
  // Another device: the page's own context is the one without signal.
  const other = await playwright.request.newContext({ baseURL });
  const token = await apiToken(other, 'admin@demo.com');
  const name = `Sucursal nueva ${Date.now()}`;
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await expect(page.locator('tbody tr').first()).toBeVisible();

  await context.setOffline(true);
  await expect(banner(page)).toBeVisible();
  const created = await other.post('/api/v1/branches', {
    headers: { Authorization: `Bearer ${token}` },
    data: { name, city: 'Salta', address: 'Belgrano 1' },
  });
  expect(created.ok()).toBe(true);

  await context.setOffline(false);
  await expect(banner(page)).toContainText('Conexión recuperada.');
  await expect(page.getByRole('row', { name })).toBeVisible();
  await expect(banner(page)).toBeHidden();
  await other.dispose();
});

test('a network without internet counts as offline and recovers by itself', async ({ page }) => {
  await login(page, 'admin@demo.com', '/admin/sucursales');
  const row = page.locator('tbody tr').first();
  await expect(row).toBeVisible();
  await page.route('**/api/v1/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(banner(page)).toContainText('Sin conexión.');
  await expect(row).toBeVisible();
  await page.unroute('**/api/v1/**');
  await expect(banner(page)).toBeHidden({ timeout: 20_000 });
  await expect(row).toBeVisible();
});

test('a customer opens a purchase and a ticket never opened before', async ({
  page,
  context,
  request,
}) => {
  const token = await apiToken(request, 'cliente@demo.com');
  const list = (await (
    await request.get('/api/v1/me/purchases?limit=50', {
      headers: { Authorization: `Bearer ${token}` },
    })
  ).json()) as Paginated<PurchaseListItem>;
  const paid = list.data.find(
    (p) => p.status === 'PAID' && +new Date(p.segmentDepartureAt) > Date.now(),
  );
  expect(paid, 'The demo customer has no coming trip: run the seed again.').toBeTruthy();
  const { code } = paid!;

  await login(page, 'cliente@demo.com', '/cuenta');
  await page.getByRole('row').filter({ hasText: code }).click();
  await expect(page.getByRole('heading', { level: 1, name: `Compra ${code}` })).toBeVisible();
  const board = page.getByRole('link', { name: 'Embarcar' }).first();
  const ticketPath = (await board.getAttribute('href'))!;
  await pageSaved(page, '/cuenta');
  await pageSaved(page, `/cuenta/compras/${code}`);
  await pageSaved(page, ticketPath);
  await querySaved(page, code);

  await context.setOffline(true);
  await page.goto('/cuenta');
  await expect(page.getByRole('row').filter({ hasText: code })).toBeVisible();
  await page.goto(`/cuenta/compras/${code}`);
  await expect(page.getByRole('heading', { level: 1, name: `Compra ${code}` })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reenviar boletos' })).toBeDisabled();
  await board.click();
  await expect(page.getByRole('img', { name: /^Código QR del boleto/ })).toBeVisible();
  await context.setOffline(false);
});

test('a buyer without an account keeps the paid purchase', async ({ page, context }) => {
  const tomorrow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(Date.now() + 86_400_000);
  await page.goto('/');
  for (const [label, text, option] of [
    ['Sube en', 'Retiro', /Terminal de Retiro/],
    ['Baja en', 'Córdoba', /Terminal de Córdoba/],
  ] as const) {
    await page.getByLabel(label).fill(text);
    await page.getByRole('option', { name: option }).click();
  }
  await page.getByLabel('Fecha').fill(tomorrow);
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();
  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();
  await page.getByLabel('Email', { exact: true }).fill('sin-cuenta@example.com');
  await page.getByLabel('Nombre', { exact: true }).fill('Olga');
  await page.getByLabel('Apellido').fill('Sinseñal');
  await page.getByLabel('Número de documento').fill('31222444');
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await page.getByLabel(/Leí y acepto las condiciones/).check();
  await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();
  await page.getByRole('button', { name: 'Aprobar el pago' }).click();
  await expect(page.getByText('Olga Sinseñal')).toBeVisible();
  const path = new URL(page.url()).pathname;
  await pageSaved(page, path);

  await context.setOffline(true);
  await page.goto(path);
  await expect(banner(page)).toContainText('Sin conexión.');
  await expect(page.getByText('Olga Sinseñal')).toBeVisible();
  await context.setOffline(false);
});

test('signing out forgets what was saved', async ({ page, context }) => {
  await login(page, 'admin@demo.com', '/admin/sucursales');
  const row = page.locator('tbody tr').first();
  await expect(row).toBeVisible();
  const text = (await row.locator('td').first().innerText()).split('\n')[0]!;
  await pageSaved(page, '/admin/sucursales');
  await querySaved(page, text);

  // Without signal too: the session is closed on the server when the connection is back.
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  const closed = page.waitForResponse('**/api/v1/auth/logout');
  await context.setOffline(false);
  expect((await closed).ok()).toBe(true);
  await page.goto('/admin/sucursales');
  await expect(page).toHaveURL(/\/login/);
});

for (const theme of ['light', 'dark'] as const) {
  test(`the banner is accessible and fits a phone (${theme})`, async ({ page, context }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.setViewportSize({ width: 375, height: 812 });
    await login(page, 'admin@demo.com', '/admin/sucursales');
    await context.setOffline(true);
    await expect(banner(page)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
    const { violations } = await new AxeBuilder({ page })
      .include('[data-testid="connection-banner"]')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(violations).toEqual([]);
    await page.screenshot({ path: test.info().outputPath(`banner-${theme}.png`) });
    await context.setOffline(false);
  });
}
