import { expect, test } from '@playwright/test';

test('home opens with the trip finder and how it works', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Ruta Nacional');
  await expect(page.getByRole('heading', { level: 1, name: '¿A dónde viajás?' })).toBeVisible();
  await expect(page.getByRole('form', { name: 'Buscar pasajes' })).toBeVisible();
  // Hold minutes come from the company settings (GET /company/public).
  await expect(page.getByText('Lo reservamos 10 minutos mientras completás.')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toContainText('Ruta Nacional');
});

test('has the logo as favicon', async ({ page, request }) => {
  await page.goto('/');
  for (const type of ['image/svg+xml', 'image/x-icon']) {
    const href = await page.locator(`link[rel="icon"][type="${type}"]`).getAttribute('href');
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    expect(res.headers()['content-type']).toContain(type);
  }
});

test('searching without picking stops asks for them', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Buscar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Elegí' })).toHaveText(
    'Elegí dónde subís y dónde bajás.',
  );
});
