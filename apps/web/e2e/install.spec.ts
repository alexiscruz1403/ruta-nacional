import { type Page, expect, test } from '@playwright/test';
import { offerInstall } from './install-prompt';

/** The installable apps other than the driver's (e2e/offline.spec.ts): public and back office. */
const PASSWORD = 'demo1234';

const banner = (page: Page) => page.getByTestId('install-banner');
const installButton = (page: Page) => page.getByRole('button', { name: 'Instalar la app' });
/** In <head>: browsers ignore a manifest linked from <body>. */
const manifestLink = (page: Page) => page.locator('head > link[rel="manifest"]');

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

const APPS = [
  { file: 'app', id: '/?app=publica', start: '/', name: 'Ruta Nacional', path: '/' },
  {
    file: 'admin',
    id: '/admin?app=administracion',
    start: '/admin',
    name: 'administración',
    path: '/admin',
    email: 'admin@demo.com',
  },
  {
    file: 'operator',
    id: '/admin?app=operaciones',
    start: '/admin',
    name: 'operaciones',
    path: '/admin',
    email: 'operador@demo.com',
  },
  {
    file: 'seller',
    id: '/admin?app=vendedor',
    start: '/admin/ventanilla',
    name: 'ventanilla',
    path: '/admin/ventanilla',
    email: 'vendedor@demo.com',
  },
];

for (const app of APPS) {
  test(`the ${app.file} app is installable from its banner`, async ({ page, request }) => {
    const res = await request.get(`/${app.file}.webmanifest`);
    expect(res.ok()).toBe(true);
    const manifest = (await res.json()) as { icons: { src: string }[] };
    expect(manifest).toMatchObject({ id: app.id, start_url: app.start, display: 'standalone' });
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);

    if (app.email) await login(page, app.email, app.path);
    // A full load too: the link must be right in the first HTML.
    await page.goto(app.path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(manifestLink(page)).toHaveAttribute('href', `/${app.file}.webmanifest`);
    await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
    await expect(banner(page)).toHaveCount(0);

    // "Ahora no" closes the banner, the button stays and opens the browser's dialog.
    await offerInstall(page);
    await expect(banner(page)).toContainText(app.name);
    await banner(page).getByRole('button', { name: 'Ahora no' }).click();
    await expect(banner(page)).toHaveCount(0);
    await installButton(page).click();
    await expect(installButton(page)).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { __installPrompted?: boolean }).__installPrompted,
      ),
    ).toBe(true);
  });
}

test('the app follows the role when someone else signs in', async ({ page }) => {
  await login(page, 'admin@demo.com', '/admin');
  await expect(manifestLink(page)).toHaveAttribute('href', '/admin.webmanifest');
  await offerInstall(page);
  await expect(banner(page)).toBeVisible();

  // Same page, no reload: the offer of the admin app must not reach the seller.
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole('button', { name: 'Entrar como Vendedor' }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible();
  await expect(manifestLink(page)).toHaveAttribute('href', '/seller.webmanifest');
  await expect(banner(page)).toHaveCount(0);
  await offerInstall(page);
  await expect(banner(page)).toContainText('ventanilla');
});

test('the public app is not offered to staff nor while choosing a trip', async ({ page }) => {
  await page.goto('/buscar');
  await expect(page.locator('main#contenido')).toBeVisible();
  await expect(manifestLink(page)).toHaveAttribute('href', '/app.webmanifest');
  await offerInstall(page);
  // The footer button proves the offer arrived.
  await expect(installButton(page)).toBeVisible();
  await expect(banner(page)).toHaveCount(0);

  await login(page, 'cliente@demo.com', '/cuenta');
  await offerInstall(page);
  await expect(banner(page)).toBeVisible();

  await page.context().clearCookies();
  await login(page, 'admin@demo.com', '/cuenta');
  await offerInstall(page);
  await expect(installButton(page)).toBeVisible();
  await expect(banner(page)).toHaveCount(0);
});

test('a page that needs signal says so instead of the browser error', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.goto('/cuenta');
  await expect(page.getByRole('heading', { name: 'Sin conexión' })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Mis compras' })).toBeVisible();
});
