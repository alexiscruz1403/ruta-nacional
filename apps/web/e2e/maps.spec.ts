import { type Page, expect, test } from '@playwright/test';

/** Demo admin from the seed (apps/api/prisma/seed.ts). */
async function login(page: Page, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

test('a click on the map loads the coordinates of a new stop', async ({ page }) => {
  await login(page, '/admin/paradas');
  await page.getByRole('button', { name: 'Nueva parada' }).click();
  const panel = page.getByRole('dialog', { name: 'Nueva parada' });
  const map = panel.getByTestId('location-map').locator('.leaflet-container');
  await expect(map).toBeVisible();
  await expect(panel.getByLabel('Latitud')).toHaveValue('');

  await map.click({ position: { x: 200, y: 130 } });
  await expect(panel.getByLabel('Latitud')).toHaveValue(/^-\d+\.\d{6}$/);
  await expect(panel.getByLabel('Longitud')).toHaveValue(/^-\d+\.\d{6}$/);
  await expect(panel.locator('.map-pin')).toHaveCount(1);
  await expect(panel.getByText('Arrastrá el marcador')).toBeVisible();

  // Typed coordinates move the pin too.
  await panel.getByLabel('Latitud').fill('-38.0055');
  await panel.getByLabel('Longitud').fill('-57.5426');
  await expect(panel.locator('.map-pin')).toHaveCount(1);
});

test('the line shows its route on a map with numbered stops', async ({ page }) => {
  await login(page, '/admin/lineas');
  await page.getByText('Buenos Aires a Córdoba', { exact: true }).first().click();
  const map = page.getByRole('img', { name: 'Mapa del recorrido' });
  await expect(map).toBeVisible();
  await expect(map.locator('.map-stop')).toHaveCount(6);
  await expect(map.locator('path.map-route')).toHaveCount(1);
  await expect(
    page.getByText(/6 paradas, de Terminal de Retiro a Terminal de Córdoba/),
  ).toBeVisible();
});
