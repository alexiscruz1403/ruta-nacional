import { type Page, expect, test } from '@playwright/test';

/** Demo users from the seed (apps/api/prisma/seed.ts). */
const PASSWORD = 'demo1234';

async function login(page: Page, email: string, next = '/admin') {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

test('signed out visitors of /admin are sent to the login and come back after it', async ({
  page,
}) => {
  await page.goto('/admin/sucursales');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fsucursales/);
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sucursales' })).toBeVisible();
  await expect(page.getByRole('row', { name: /Casa central Retiro/ })).toBeVisible();
});

test('wrong credentials show a generic message', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('incorrecta');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'No pudimos ingresar' })).toContainText(
    'El email o la contraseña no son correctos',
  );
});

test('the admin sees the whole rail and the session survives a reload', async ({ page }) => {
  await login(page, 'admin@demo.com');
  const rail = page.getByRole('navigation', { name: 'Backoffice' });
  for (const item of [
    'Tablero',
    'Configuración',
    'Usuarios',
    'Sucursales',
    'Terminales',
    'Líneas',
    'Paradas',
    'Vehículos',
    'Planos',
    'Conductores',
  ]) {
    await expect(rail.getByRole('link', { name: item })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible();
});

test('a seller only sees the dashboard and gets a 403 screen elsewhere', async ({ page }) => {
  await login(page, 'vendedor@demo.com');
  const rail = page.getByRole('navigation', { name: 'Backoffice' });
  await expect(rail.getByRole('link', { name: 'Tablero' })).toBeVisible();
  await expect(rail.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);

  await page.goto('/admin/usuarios');
  await expect(page.getByRole('heading', { level: 1, name: 'Sin permiso' })).toBeVisible();
  await expect(page.getByRole('main').getByText('Vendedor')).toBeVisible();
});

test('the admin creates a branch from the side panel', async ({ page }) => {
  const name = `Sucursal e2e ${Date.now()}`;
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await page.getByRole('button', { name: 'Nueva sucursal' }).click();
  const panel = page.getByRole('dialog', { name: 'Nueva sucursal' });
  await panel.getByRole('button', { name: 'Crear sucursal' }).click();
  await expect(panel.getByText('El nombre es obligatorio.')).toBeVisible();

  await panel.getByLabel('Nombre').fill(name);
  await panel.getByLabel('Ciudad').fill('Mendoza');
  await panel.getByLabel('Dirección').fill('Videla 100');
  await panel.getByRole('button', { name: 'Crear sucursal' }).click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toBeVisible();
});

test('the password field can be shown and hidden', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel('Contraseña', { exact: true });
  await password.fill(PASSWORD);
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Ocultar contraseña' }).click();
  await expect(password).toHaveAttribute('type', 'password');
});

test('the operator creates a two deck seat layout and lands on its page', async ({ page }) => {
  const name = `Plano e2e ${Date.now()}`;
  await login(page, 'operador@demo.com', '/admin/planos/nuevo');
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo plano' })).toBeVisible();
  await page.getByLabel('Nombre').fill(name);

  // Pressing a seat of the selected type again leaves it empty (an aisle).
  await expect(page.getByRole('radio', { name: 'Semicama' })).toBeChecked();
  await page.getByRole('button', { name: /^Fila 1, columna 1:/ }).click();
  await expect(page.getByRole('button', { name: 'Fila 1, columna 1: vacío' })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^Fila 1, columna 2: Semicama, asiento 1$/ }),
  ).toBeVisible();

  // The upper deck has its own size; its fields can be emptied while typing.
  await page.getByLabel('Pisos').selectOption('2');
  await page.getByRole('radio', { name: 'Piso 2 (arriba)' }).click();
  const cols = page.getByLabel('Columnas del piso 2');
  await cols.fill('');
  await expect(page.getByText('Completalo.')).toBeVisible();
  await cols.fill('4');
  await page.getByRole('button', { name: 'Llenar el piso' }).click();
  await expect(page.getByRole('button', { name: /^Fila 1, columna 4: Semicama/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Fila 1, columna 5:/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Crear plano' }).click();
  await expect(page).toHaveURL(/\/admin\/planos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
});

test('a new terminal shows up as a stop and the next new form starts empty', async ({ page }) => {
  const name = `Terminal e2e ${Date.now()}`;
  await login(page, 'admin@demo.com', '/admin/terminales');
  await page.getByRole('button', { name: 'Nueva terminal' }).click();
  let panel = page.getByRole('dialog', { name: 'Nueva terminal' });
  await panel.getByLabel('Nombre').fill(name);
  await panel.getByLabel('Ciudad').fill('Bahía Blanca');
  await panel.getByLabel('Provincia').selectOption('Buenos Aires');
  await panel.getByLabel('Dirección').fill('Brown 1700');
  await panel.getByRole('button', { name: 'Crear terminal' }).click();
  await expect(panel).toBeHidden();

  await page.getByRole('button', { name: 'Nueva terminal' }).click();
  panel = page.getByRole('dialog', { name: 'Nueva terminal' });
  await expect(panel.getByLabel('Nombre')).toHaveValue('');
  await expect(panel.getByLabel('Provincia')).toHaveValue('');
  await panel.getByRole('button', { name: 'Cancelar' }).click();

  await page.goto('/admin/paradas');
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('row', { name: new RegExp(name) }).click();
  await expect(page.getByRole('dialog').getByText('Se edita desde Terminales')).toBeVisible();
});

test('the operator creates a line and saves its outbound stops', async ({ page }) => {
  const code = `E${Date.now() % 100000}`;
  await login(page, 'operador@demo.com', '/admin/lineas');
  await page.getByRole('button', { name: 'Nueva línea' }).click();
  const panel = page.getByRole('dialog', { name: 'Nueva línea' });
  await panel.getByLabel('Código').fill(code);
  await panel.getByLabel('Nombre').fill('Rosario a Mendoza directo');
  await panel.getByRole('button', { name: 'Crear línea' }).click();
  await expect(page.getByRole('heading', { level: 1, name: new RegExp(code) })).toBeVisible();

  await page.getByLabel('Nombre del recorrido').fill('Rosario a Mendoza');
  await page.getByRole('button', { name: 'Crear recorrido' }).click();

  const search = page.getByRole('combobox', { name: 'Agregar una parada al final' });
  for (const stop of ['Terminal Mariano Moreno', 'Terminal del Sol']) {
    await search.fill(stop);
    await page.getByRole('option', { name: new RegExp(stop) }).click();
  }
  const save = page.getByRole('button', { name: 'Guardar recorrido' });
  // The last stop has no fare yet: the editor says so and does not let it save.
  await expect(page.getByText('Revisá la parada 2: Terminal del Sol')).toBeVisible();
  await expect(save).toBeDisabled();

  await page.getByLabel('Tarifa acumulada hasta Terminal del Sol').fill('52000');
  await save.click();
  await expect(page.getByText('Recorrido guardado: 2 paradas')).toBeVisible();
});

test('the operator sees the drivers with an expired license', async ({ page }) => {
  await login(page, 'operador@demo.com', '/admin/conductores');
  await expect(page.getByRole('heading', { level: 1, name: 'Conductores' })).toBeVisible();
  await expect(page.getByText('Hay 1 licencia vencida')).toBeVisible();
  await page.getByRole('button', { name: 'Ver vencidas' }).click();
  const rows = page.getByRole('row').filter({ hasText: 'Vencida' });
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('Carla Ortiz');
});

test.describe('on mobile', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('lists show cards instead of a table and a card opens the detail', async ({ page }) => {
    await login(page, 'admin@demo.com', '/admin/sucursales');
    const list = page.getByRole('list', { name: 'Sucursales' });
    await expect(list).toBeVisible();
    await expect(page.getByRole('table')).toBeHidden();
    await list.getByRole('button', { name: /Casa central Retiro/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
