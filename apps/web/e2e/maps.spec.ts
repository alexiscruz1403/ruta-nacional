import { type APIRequestContext, type Page, expect, test } from '@playwright/test';
import { type Line } from '@boleteria/shared';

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

/** Leaves the outbound L1 straight again, so each run starts from the seed. */
async function straightenL1(request: APIRequestContext) {
  const login = await request.post('/api/v1/auth/login', {
    data: { email: 'admin@demo.com', password: 'demo1234' },
  });
  const auth = {
    Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}`,
  };
  const lines = (await (await request.get('/api/v1/lines?limit=50', { headers: auth })).json()) as {
    data: Line[];
  };
  const l1 = lines.data.find((l) => l.code === 'L1')!;
  const outbound = l1.routes.find((r) => r.direction === 'OUTBOUND')!;
  const res = await request.put(`/api/v1/routes/${outbound.id}/path`, {
    headers: auth,
    data: { legs: [] },
  });
  expect(res.ok()).toBe(true);
}

test('the route path follows the roads and is adjusted by hand', async ({ page, request }) => {
  await straightenL1(request);
  await login(page, '/admin/lineas');
  await page.getByText('Buenos Aires a Córdoba', { exact: true }).first().click();
  await expect(page.getByText('Las paradas se unen en línea recta.')).toBeVisible();
  await page.getByRole('button', { name: 'Editar trazado' }).click();

  const legs = page.getByTestId('route-leg');
  await expect(legs).toHaveCount(5);
  await page.getByRole('button', { name: 'Trazar todo por rutas' }).click();
  await expect(legs.filter({ hasText: 'por rutas' })).toHaveCount(5);

  // The first leg goes back to straight, then gets one waypoint clicked on its line.
  await legs
    .first()
    .getByRole('button', { name: /^Dejar en línea recta/ })
    .click();
  await expect(legs.first()).toContainText('en línea recta');
  await legs.first().getByRole('button', { name: /^1\. / }).click();
  const map = page.getByTestId('route-path-map');
  // The middle of a straight leg is on its line. A locator click waits until nothing covers
  // it (the "trazados por rutas" toast sits over this corner for a few seconds).
  await map.locator('path.map-route-selected').click();
  // Every leg is brand blue (--series-1); the chosen one adds a yellow halo.
  await expect(map.locator('path.map-route-muted').first()).toHaveCSS('stroke', 'rgb(13, 58, 107)');
  await expect(map.locator('path.map-route-halo')).toHaveCount(1);
  // The stops are labels: a click near one must reach the line under it.
  await expect(map.locator('.map-stop').first()).toHaveCSS('pointer-events', 'none');
  await expect(map.locator('.map-waypoint')).toHaveCount(1);
  await expect(legs.first()).toContainText('ajustado a mano, 1 punto');

  await page.getByRole('button', { name: 'Guardar trazado' }).click();
  await expect(page.getByText('5 de 5 tramos siguen el camino real.')).toBeVisible();
  const route = page.getByRole('img', { name: 'Mapa del recorrido' }).locator('path.map-route');
  // A straight line has one vertex per stop; Leaflet smooths the rest by pixels, so only the
  // waypoints that bend the line at this zoom are drawn.
  const vertices = ((await route.getAttribute('d')) ?? '').match(/[ML]/g)?.length ?? 0;
  expect(vertices).toBeGreaterThan(6);

  await straightenL1(request);
});
