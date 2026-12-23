import { type Page, expect, test } from '@playwright/test';

/** Tomorrow in Argentina: the seed's trips (L1 07:00 and 22:30) run every day. */
function tomorrow(): string {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function pickStop(page: Page, label: string, text: string, option: RegExp) {
  await page.getByLabel(label).fill(text);
  await page.getByRole('option', { name: option }).click();
}

test('anonymous purchase: search, segment and seat, passengers and summary', async ({ page }) => {
  await page.goto('/');
  await pickStop(page, 'Sube en', 'Retiro', /Terminal de Retiro/);
  await pickStop(page, 'Baja en', 'Córdoba', /Terminal de Córdoba/);
  await page.getByLabel('Fecha').fill(tomorrow());
  await page.getByRole('button', { name: 'Buscar' }).click();

  await expect(
    page.getByRole('heading', { level: 1, name: /Terminal de Retiro.*Terminal de Córdoba/ }),
  ).toBeVisible();
  await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();

  // Segment: board in Rosario instead of Retiro (first touch sets the boarding stop).
  await expect(page.getByRole('group', { name: /Recorrido/ })).toBeVisible();
  await page.getByRole('button', { name: /^Terminal Mariano Moreno \d/ }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: /Terminal Mariano Moreno.*Terminal de Córdoba/ }),
  ).toBeVisible();

  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /, elegido$/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();

  await expect(page).toHaveURL(/\/checkout\/BL-[2-9A-Z]{6}$/);
  await expect(page.getByRole('timer')).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('pasajera@');
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  await page.getByLabel('Apellido').fill('Prueba');
  await page.getByLabel('Número de documento').fill('30123456');
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Revisá estos datos' })).toContainText(
    'Email: Ingresá un email válido.',
  );

  await page.getByLabel('Email', { exact: true }).fill('pasajera@example.com');
  await page.getByRole('button', { name: 'Ver el resumen' }).click();

  await expect(page).toHaveURL(/\/resumen$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Resumen' })).toBeVisible();
  await expect(page.getByText('Ana Prueba').first()).toBeVisible();
  // Paying needs the terms accepted first.
  await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();
  await expect(page.getByText('Para pagar, aceptá las condiciones de compra.')).toBeVisible();
  await expect(page).toHaveURL(/\/resumen$/);

  // Back to the map from the steps: the hold is kept and its seat is still chosen.
  const code = /BL-[2-9A-Z]{6}/.exec(page.url())![0];
  await page.getByRole('link', { name: 'Volver a Tramo y asientos' }).click();
  await expect(page.getByText('Tus asientos siguen reservados')).toBeVisible();
  const chosen = page.getByRole('button', { name: /, elegido$/ });
  await expect(chosen).toHaveCount(1);

  // Another seat: the same purchase changes it and the passenger is still there.
  await chosen.click();
  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .last()
    .click();
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/${code}$`));
  await expect(page.getByLabel('Nombre', { exact: true })).toHaveValue('Ana');

  // The browser's back button also finds the hold, with the seat free to pick for this buyer.
  await page.goBack();
  await expect(page.getByText('Tus asientos siguen reservados')).toBeVisible();
  await expect(page.getByRole('button', { name: /, elegido$/ })).toHaveCount(1);
  await page.goForward();
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await expect(page).toHaveURL(/\/resumen$/);
  await page.getByRole('link', { name: 'Volver al paso anterior' }).click();
  await expect(page).toHaveURL(new RegExp(`/checkout/${code}$`));
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await expect(page).toHaveURL(/\/resumen$/);

  // Releasing goes back to the map with the same segment.
  await page.getByRole('button', { name: 'Liberar asientos y volver' }).click();
  await expect(page).toHaveURL(/\/viaje\/[^/]+\/asientos\?from=4&to=6/);
});

test('anonymous purchase paid in the payment simulator shows the boarding ticket', async ({
  page,
}) => {
  await page.goto('/');
  await pickStop(page, 'Sube en', 'Retiro', /Terminal de Retiro/);
  await pickStop(page, 'Baja en', 'Córdoba', /Terminal de Córdoba/);
  await page.getByLabel('Fecha').fill(tomorrow());
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();

  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();
  await expect(page).toHaveURL(/\/checkout\/BL-[2-9A-Z]{6}$/);
  await page.getByLabel('Email', { exact: true }).fill('pagadora@example.com');
  await page.getByLabel('Nombre', { exact: true }).fill('Paula');
  await page.getByLabel('Apellido').fill('Pagadora');
  await page.getByLabel('Número de documento').fill('31222333');
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await expect(page).toHaveURL(/\/resumen$/);
  const code = /BL-[2-9A-Z]{6}/.exec(page.url())![0];

  await page.getByLabel(/Leí y acepto las condiciones/).check();
  await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();

  // Without an access token the API uses the local simulator instead of Mercado Pago.
  await expect(page).toHaveURL(/\/pago-de-prueba\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Pago de prueba' })).toBeVisible();
  await page.getByRole('button', { name: 'Aprobar el pago' }).click();

  await expect(page).toHaveURL(new RegExp(`/compra/${code}`));
  await expect(
    page.getByRole('heading', { level: 1, name: '¡Listo, ya tenés tus boletos!' }),
  ).toBeVisible();
  await expect(page.getByText('Pagada').first()).toBeVisible();
  await expect(page.getByText('Paula Pagadora')).toBeVisible();

  await page.getByRole('link', { name: 'Embarcar' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/compra/${code}/boletos/TK-[2-9A-Z]{6}$`));
  await expect(page.getByText('Subí el brillo de la pantalla')).toBeVisible();
});

test('a customer sees their purchases in Mis compras and opens one', async ({ page }) => {
  await page.goto('/login?next=%2Fcuenta');
  await page.getByLabel('Email').fill('cliente@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Mis compras' })).toBeVisible();
  // The seed's purchase with a cancelled ticket and a partial refund.
  const row = page.getByRole('row').filter({ hasText: 'Reintegro parcial' });
  await row.first().click();
  await expect(page).toHaveURL(/\/cuenta\/compras\/BL-[2-9A-Z]{6}$/);
  await expect(page.getByText('Este boleto ya no es válido')).toBeVisible();
  await expect(page.getByText('Total reintegrado')).toBeVisible();
});

test('a customer loads /compra of their purchase directly', async ({ page }) => {
  await page.goto('/login?next=%2Fcuenta');
  await page.getByLabel('Email').fill('cliente@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.getByRole('row').filter({ hasText: 'Reintegro parcial' }).first().click();
  await expect(page).toHaveURL(/\/cuenta\/compras\/BL-[2-9A-Z]{6}$/);
  const code = /BL-[2-9A-Z]{6}/.exec(page.url())![0];

  // The session comes back late: the purchase must be asked for with it, not before.
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    await route.continue();
  });
  await page.goto(`/compra/${code}`);
  await expect(page.getByText('Total reintegrado')).toBeVisible();
  await expect(page.getByText('No encontramos la compra')).toHaveCount(0);
});

test('an admin buys online on the public site and finds it in Mis compras', async ({ page }) => {
  await page.goto('/login?next=%2F');
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('link', { name: 'Backoffice' })).toBeVisible();

  await pickStop(page, 'Sube en', 'Retiro', /Terminal de Retiro/);
  await pickStop(page, 'Baja en', 'Córdoba', /Terminal de Córdoba/);
  await page.getByLabel('Fecha').fill(tomorrow());
  await page.getByRole('button', { name: 'Buscar' }).click();
  await page.getByRole('link', { name: /Elegir el viaje de las 07:00/ }).click();
  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();

  // An online purchase of the account: the tickets go to its email.
  await expect(page.getByText('el email de tu cuenta')).toBeVisible();
  await page.getByLabel('Nombre', { exact: true }).fill('Marta');
  await page.getByLabel('Apellido').fill('Sosa');
  await page.getByLabel('Número de documento').fill('27444555');
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await expect(page).toHaveURL(/\/resumen$/);
  const code = /BL-[2-9A-Z]{6}/.exec(page.url())![0];
  await page.getByLabel(/Leí y acepto las condiciones/).check();
  await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();
  await expect(page).toHaveURL(/\/pago-de-prueba\//);
  await page.getByRole('button', { name: 'Aprobar el pago' }).click();
  await expect(page).toHaveURL(new RegExp(`/compra/${code}`));

  await page.goto('/cuenta');
  await expect(page.getByRole('link', { name: 'Ir al backoffice' })).toBeVisible();
  await page.getByRole('row').filter({ hasText: 'Pagada' }).first().click();
  await expect(page).toHaveURL(new RegExp(`/cuenta/compras/${code}$`));
  // A fresh load waits for the session instead of asking without it.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: `Compra ${code}` })).toBeVisible();
  await expect(page.getByText('Mercado Pago')).toBeVisible();
});
