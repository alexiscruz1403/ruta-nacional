import { expect, test } from '@playwright/test';

test('home loads and reports the API as available', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Boletería');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Pasajes de media y larga distancia' }),
  ).toBeVisible();
  await expect(page.getByText('API disponible, base de datos conectada')).toBeVisible();
});
