import { type Locator, type Page, expect, test } from '@playwright/test';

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
    'Viajes',
    'Configuración',
    'Usuarios',
    'Sucursales',
    'Terminales',
    'Líneas',
    'Paradas',
    'Horarios',
    'Vehículos',
    'Planos',
    'Conductores',
  ]) {
    await expect(rail.getByRole('link', { name: item })).toBeVisible();
  }
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible();
});

test('a seller only sees the sales screens and gets a 403 screen elsewhere', async ({ page }) => {
  await login(page, 'vendedor@demo.com');
  const rail = page.getByRole('navigation', { name: 'Backoffice' });
  for (const item of ['Tablero', 'Ventanilla', 'Compras']) {
    await expect(rail.getByRole('link', { name: item })).toBeVisible();
  }
  await expect(rail.getByRole('link', { name: 'Usuarios' })).toHaveCount(0);
  await expect(rail.getByRole('link', { name: 'Reportes' })).toHaveCount(0);
  await expect(page.getByText(/Ventas de hoy en tu sucursal/i)).toBeVisible();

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

test('the admin finds the new branch in the audit log, in plain words', async ({ page }) => {
  const name = `Sucursal auditada ${Date.now()}`;
  await login(page, 'admin@demo.com', '/admin/sucursales');
  await page.getByRole('button', { name: 'Nueva sucursal' }).click();
  const panel = page.getByRole('dialog', { name: 'Nueva sucursal' });
  await panel.getByLabel('Nombre').fill(name);
  await panel.getByLabel('Ciudad').fill('Salta');
  await panel.getByLabel('Dirección').fill('Belgrano 1');
  await panel.getByRole('button', { name: 'Crear sucursal' }).click();
  await expect(panel).toBeHidden();

  await page
    .getByRole('navigation', { name: 'Backoffice' })
    .getByRole('link', { name: 'Auditoría' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Auditoría' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sobre' }).selectOption('branches');
  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toContainText('Creó una sucursal');
  await expect(row).toContainText('Marta Sosa');
  await row.click();
  const detail = page.getByRole('dialog', { name: 'Creó una sucursal' });
  await expect(detail).toContainText('Administrador');

  // Seeded entries read in Spanish too, never as codes.
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: 'Sobre' }).selectOption('purchases');
  await expect(
    page.getByRole('cell', { name: /Registró un pago en efectivo|La compra quedó pagada/ }).first(),
  ).toBeVisible();
  await expect(page.getByText('CASH_PAYMENT')).toHaveCount(0);
});

test('only admins open the audit log', async ({ page }) => {
  await login(page, 'operador@demo.com');
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Backoffice' }).getByRole('link', { name: 'Auditoría' }),
  ).toHaveCount(0);
  await page.goto('/admin/auditoria');
  await expect(page.getByRole('heading', { level: 1, name: 'Sin permiso' })).toBeVisible();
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

/** Picks the first option that can be chosen (not disabled and not the empty one). */
async function pickFirstAvailable(select: Locator) {
  const value = await select
    .locator('option:not([disabled]):not([value=""])')
    .first()
    .getAttribute('value');
  await select.selectOption(value!);
}

test('the operator creates a schedule, generates its trip and assigns it', async ({ page }) => {
  // A time and a day no other run is likely to use, far from the seeded trips.
  const seconds = Math.floor(Date.now() / 1000);
  const time = `0${Math.floor(seconds / 60) % 5}:${String(seconds % 60).padStart(2, '0')}`;
  const day = new Date(Date.now() + (60 + (seconds % 25)) * 86_400_000).toISOString().slice(0, 10);

  await login(page, 'operador@demo.com', '/admin/horarios');
  await page.getByRole('button', { name: 'Nuevo horario' }).click();
  const panel = page.getByRole('dialog', { name: 'Nuevo horario' });
  await pickFirstAvailable(panel.getByLabel('Recorrido'));
  await panel.getByLabel('Hora de salida').fill(time);
  await panel.getByLabel('Vigente desde').fill(day);
  await panel.getByLabel('Vigente hasta').fill(day);
  await panel.getByRole('button', { name: 'Crear horario' }).click();
  await expect(panel).toBeHidden();

  await page.goto('/admin/horarios/generar');
  await page.getByRole('button', { name: 'Ninguno' }).click();
  await page
    .getByRole('checkbox', { name: new RegExp(time) })
    .first()
    .check();
  await page.getByLabel('Desde').fill(day);
  await page.getByLabel('Hasta').fill(day);
  await expect(page.getByText('Se van a crear 1 viaje')).toBeVisible();
  await page.getByRole('button', { name: 'Generar 1 viaje' }).click();
  await expect(page.getByText('Se creó 1 viaje')).toBeVisible();
  await expect(page.getByText('Si lo corrés otra vez no se crea nada nuevo.')).toBeVisible();

  await page.getByRole('link', { name: 'Ver viajes' }).click();
  await page
    .getByRole('row', { name: new RegExp(time) })
    .first()
    .click();
  await expect(page.getByText(/Falta asignar vehículo y conductor/)).toBeVisible();
  await page.getByRole('button', { name: 'Asignar', exact: true }).click();
  const assign = page.getByRole('dialog', { name: 'Asignar vehículo y conductor' });
  await pickFirstAvailable(assign.getByLabel('Vehículo'));
  await pickFirstAvailable(assign.getByLabel('Conductor'));
  await assign.getByRole('button', { name: 'Guardar asignación' }).click();
  await expect(assign).toBeHidden();
  await expect(page.getByText('Asignación guardada')).toBeVisible();
  await expect(page.getByText(/Falta asignar/)).toHaveCount(0);
});

test('the admin sees the dashboard figures of the day', async ({ page }) => {
  await login(page, 'admin@demo.com');
  await expect(page.getByRole('heading', { level: 1, name: 'Tablero' })).toBeVisible();
  for (const figure of [/Ventas de hoy/i, /Boletos vendidos/i, /Ocupación de hoy/i]) {
    await expect(page.getByText(figure).first()).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Ventas de la semana' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Salidas de hoy' })).toBeVisible();
});

test('the operator goes through the three reports and exports each one', async ({ page }) => {
  await login(page, 'operador@demo.com', '/admin/reportes');
  await expect(page.getByRole('heading', { level: 1, name: 'Reportes' })).toBeVisible();
  const exportCsv = async (file: RegExp) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Exportar CSV' }).click();
    expect((await download).suggestedFilename()).toMatch(file);
  };

  await expect(page.getByRole('heading', { name: 'Por línea' })).toBeVisible();
  await expect(page.getByRole('meter').first()).toBeVisible();
  await exportCsv(/\.csv$/);

  await page.getByRole('radio', { name: 'Ventas' }).click();
  await expect(page).toHaveURL(/tab=ventas/);
  await expect(page.getByRole('heading', { name: 'Ventas por día' })).toBeVisible();
  await page.getByRole('radio', { name: 'Canal' }).click();
  await expect(page.getByRole('heading', { name: 'Ventas por canal' })).toBeVisible();
  await exportCsv(/\.csv$/);

  await page.getByRole('radio', { name: 'Puntualidad' }).click();
  await expect(page.getByRole('heading', { name: 'Demora promedio por línea' })).toBeVisible();
  await exportCsv(/\.csv$/);
});

test('a trip from the occupancy report shows its occupancy by segment', async ({ page }) => {
  await login(page, 'admin@demo.com', '/admin/reportes');
  await page.getByRole('heading', { name: 'Por viaje' }).waitFor();
  await page
    .getByRole('row')
    .filter({ has: page.getByRole('meter') })
    .last()
    .click();
  await expect(page).toHaveURL(/\/admin\/viajes\/[0-9a-f-]{36}/);
  await expect(page.getByRole('heading', { name: 'Ocupación' })).toBeVisible();
  await expect(page.getByRole('meter', { name: 'Ocupación promedio por tramo' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Pasajeros a bordo por tramo' })).toBeVisible();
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

/** Tomorrow in Argentina, when the seed's trips still have free seats. */
function tomorrow(): string {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

test('the seller sells a ticket at the box office in cash with change', async ({ page }) => {
  await login(page, 'vendedor@demo.com', '/admin/ventanilla');
  await expect(page.getByRole('heading', { level: 1, name: 'Ventanilla' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Día' }).fill(tomorrow());
  // Not the first trip of the list: near midnight it leaves in minutes and may be sold out.
  await page
    .getByRole('list', { name: 'Viajes del día' })
    .getByRole('button', { name: /22:30.*L1.*Buenos Aires a Córdoba/ })
    .click();

  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Reservar 1 asiento' }).click();

  await page.getByLabel('Nombre', { exact: true }).fill('Bruno');
  await page.getByLabel('Apellido').fill('Ventanilla');
  await page.getByLabel('Número', { exact: true }).fill('29444555');

  const cobro = page.getByRole('complementary').filter({ hasText: 'Cobro' });
  await cobro.getByLabel('Recibido').fill('1');
  const charge = cobro.getByRole('button', { name: /^Cobrar \$/ });
  await charge.click();
  await expect(cobro.getByText(/^Faltan /)).toBeVisible();

  await cobro.getByLabel('Recibido').fill('500000');
  await expect(cobro.getByText('Vuelto')).toBeVisible();
  await charge.click();

  const dialog = page.getByRole('dialog', { name: 'Venta registrada' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('en efectivo en ventanilla');
  await expect(dialog).toContainText('VENTANILLA, Bruno');
  await dialog.getByRole('button', { name: 'Nueva venta' }).click();
  await expect(dialog).toBeHidden();
});

test('the box office finds the trips between two stops', async ({ page }) => {
  await login(page, 'vendedor@demo.com', '/admin/ventanilla');
  await page.getByRole('textbox', { name: 'Día' }).fill(tomorrow());
  const pickStop = async (label: string, text: string) => {
    await page.getByRole('combobox', { name: label }).fill(text);
    await page
      .getByRole('option', { name: new RegExp(text) })
      .first()
      .click();
  };
  await pickStop('Sube en', 'Rosario');
  await expect(page.getByText(/^Elegí también dónde baja/)).toBeVisible();
  await pickStop('Baja en', 'Córdoba');

  const trips = page.getByRole('list', { name: 'Viajes del tramo' });
  const trip = trips.locator('button:enabled').first();
  await expect(trip).toContainText(/asientos? libres?/);
  await trip.click();
  // The segment is already set: Rosario is not the first stop of the route.
  const cobro = page.getByRole('complementary').filter({ hasText: 'Cobro' });
  await expect(cobro).toContainText(/Mariano Moreno a Terminal de Córdoba, sale/);

  await page.getByRole('button', { name: 'Ver todos los viajes del día' }).click();
  await expect(page.getByRole('list', { name: 'Viajes del día' })).toBeVisible();
  await expect(cobro).not.toContainText('Mariano Moreno');
});

test('the login enters with one click as each demo role', async ({ page, context }) => {
  const homes: [string, RegExp][] = [
    ['Administrador', /\/admin$/],
    ['Operaciones', /\/admin$/],
    ['Vendedor', /\/admin$/],
    ['Conductor', /\/driver$/],
    ['Cliente', /\/$/],
  ];
  for (const [role, home] of homes) {
    await context.clearCookies();
    await page.goto('/login');
    await page.getByRole('button', { name: `Entrar como ${role}` }).click();
    await expect(page).toHaveURL(home);
  }
});
