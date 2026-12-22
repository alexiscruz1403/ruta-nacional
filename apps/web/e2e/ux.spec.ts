import { DEMO_PASSWORD } from '@boleteria/shared';
import { type APIRequestContext, type Page, expect, test } from '@playwright/test';

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

async function createBranch(request: APIRequestContext, name: string) {
  const session = await request.post('/api/v1/auth/login', {
    data: { email: 'admin@demo.com', password: DEMO_PASSWORD },
  });
  const { accessToken } = (await session.json()) as { accessToken: string };
  const res = await request.post('/api/v1/branches', {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { name, city: 'Salta', address: 'Belgrano 1' },
  });
  expect(res.ok()).toBe(true);
}

const rail = (page: Page) => page.getByRole('navigation', { name: 'Backoffice' });

test('"Actualizar" brings what someone else changed, without reloading', async ({
  page,
  request,
}) => {
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  await expect(page.getByText(/^Actualizado \d\d:\d\d$/)).toBeVisible();
  const name = `Sucursal refresco ${Date.now()}`;
  await createBranch(request, name);
  await page.evaluate(() => ((window as unknown as { same: boolean }).same = true));
  await expect(page.getByRole('row', { name })).toHaveCount(0);
  await page.getByRole('button', { name: 'Actualizar' }).click();
  await expect(page.getByRole('row', { name })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
});

test('the driver cannot refresh without signal', async ({ page, context }) => {
  await login(page, 'conductor@demo.com', '/driver');
  const refresh = page.getByRole('button', { name: 'Actualizar' });
  await expect(refresh).toBeEnabled();
  await context.setOffline(true);
  await expect(refresh).toBeDisabled();
  await context.setOffline(false);
  await expect(refresh).toBeEnabled();
});

test('a slow screen shows its skeleton, never a blank page', async ({ page }) => {
  await login(page, 'admin@demo.com', '/admin/empresa');
  await expect(page.getByLabel('Razón social')).toBeVisible();
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.route('**/api/v1/company', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.reload();
  // The session first, then the form.
  await expect(page.locator('.skeleton').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Configuración' })).toBeVisible();
  await expect(page.getByText('Cargando la configuración…')).toBeAttached();
  await expect(page.getByLabel('Razón social')).toBeVisible();
  await expect(page.locator('.skeleton')).toHaveCount(0);
});

test('pages change with a transition that does not swallow clicks', async ({ page }) => {
  await page.addInitScript(() => {
    const start = document.startViewTransition.bind(document);
    const w = window as unknown as { transitions: number };
    w.transitions = 0;
    document.startViewTransition = ((arg: ViewTransitionUpdateCallback) => {
      w.transitions += 1;
      return start(arg);
    }) as typeof document.startViewTransition;
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await expect(page.locator('tbody tr').first()).toBeVisible();
  const count = () =>
    page.evaluate(() => (window as unknown as { transitions: number }).transitions);
  const before = await count();
  await rail(page).getByRole('link', { name: 'Terminales' }).click();
  // Right away, while the first one may still be running.
  await rail(page).getByRole('link', { name: 'Usuarios' }).click();
  await expect(page).toHaveURL(/\/admin\/usuarios$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Usuarios' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  expect(await count()).toBeGreaterThan(before);

  // Filters stay on the same page: nothing animates.
  await page.goto('/admin/reportes');
  await page.getByRole('radio', { name: 'Ventas' }).click();
  await expect(page).toHaveURL(/tab=ventas/);
  await expect(page.getByRole('heading', { name: /Ventas por/ })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Ventas' })).toBeChecked();
  expect(await count()).toBe(0);
  expect(errors).toEqual([]);
});
