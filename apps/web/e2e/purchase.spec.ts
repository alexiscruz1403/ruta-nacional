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
  await page.getByRole('button', { name: /^Terminal Mariano Moreno,/ }).click();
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
  await expect(page.getByRole('button', { name: 'Pagar con Mercado Pago' })).toBeDisabled();
  await expect(page.getByText('El pago online llega pronto')).toBeVisible();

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
