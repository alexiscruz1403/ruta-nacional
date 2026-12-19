import { expect, test } from '@playwright/test';

test.use({ colorScheme: 'light' });

test('the theme follows the system and the choice survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('button', { name: 'Tema: Sistema. Cambiar a Claro' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await expect(html).toHaveCSS('color-scheme', 'light');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Tema: Claro. Cambiar a Oscuro' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  // Tokens switch with the theme: the page ground is the dark one.
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(10, 18, 29)');
});
