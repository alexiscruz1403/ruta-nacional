import { DEMO_PASSWORD } from '@boleteria/shared';
import { type Page, expect, test } from '@playwright/test';

async function login(page: Page, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill('admin@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill(DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
}

const warning = (page: Page) => page.getByRole('dialog', { name: 'Tenés cambios sin guardar' });
const rail = (page: Page) => page.getByRole('navigation', { name: 'Backoffice' });

test('leaving a page with unsaved changes asks first', async ({ page }) => {
  await login(page, '/admin/sucursales');
  await rail(page).getByRole('link', { name: 'Configuración' }).click();
  const phone = page.getByLabel('Teléfono');
  const original = await phone.inputValue();
  await expect(phone).toBeVisible();

  // Nothing typed: no question.
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await expect(page).toHaveURL(/\/admin\/sucursales$/);
  await rail(page).getByRole('link', { name: 'Configuración' }).click();

  // Cancel stays, with what was typed.
  await phone.fill('011 4000-1111');
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await warning(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(page).toHaveURL(/\/admin\/empresa$/);
  await expect(phone).toHaveValue('011 4000-1111');

  // Back and F5 ask too.
  await page.evaluate(() => history.back());
  await expect(warning(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(warning(page)).toBeHidden();
  await page.keyboard.press('F5');
  await warning(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(phone).toHaveValue('011 4000-1111');

  // The browser's own reload shows its own message.
  const native = page.waitForEvent('dialog');
  const reload = page.reload().catch(() => undefined);
  const dialog = await native;
  expect(dialog.type()).toBe('beforeunload');
  await dialog.accept();
  await reload;
  await expect(phone).toHaveValue(original);

  // A save that fails keeps the page, with the error in sight.
  const name = page.getByLabel('Razón social');
  const legalName = await name.inputValue();
  await name.fill('');
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await warning(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(warning(page)).toBeHidden();
  await expect(page).toHaveURL(/\/admin\/empresa$/);
  await expect(name).toHaveAttribute('aria-invalid', 'true');

  // A save that works goes on to where the link pointed.
  await name.fill(legalName);
  await phone.fill('011 4000-2222');
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await warning(page).getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/sucursales$/);
  await rail(page).getByRole('link', { name: 'Configuración' }).click();
  await expect(phone).toHaveValue('011 4000-2222');

  // Discarding leaves without saving. After saving, nothing asks.
  await phone.fill(original);
  await page.getByRole('button', { name: 'Guardar la configuración' }).click();
  // The first save's toast may still be there: the button is back, with nothing to save.
  await expect(page.getByRole('button', { name: 'Guardar la configuración' })).toBeDisabled();
  await phone.fill('1');
  await rail(page).getByRole('link', { name: 'Sucursales' }).click();
  await warning(page).getByRole('button', { name: 'Salir sin guardar' }).click();
  await expect(page).toHaveURL(/\/admin\/sucursales$/);
  await rail(page).getByRole('link', { name: 'Configuración' }).click();
  await expect(phone).toHaveValue(original);
});

test('closing a side panel asks only when something was typed', async ({ page }) => {
  // Every edit panel opens clean: Escape closes it with no question.
  for (const [path, row] of [
    ['/admin/vehiculos', /Editar/],
    ['/admin/usuarios', /Editar/],
    ['/admin/horarios', /Editar/],
    ['/admin/terminales', /Editar/],
    ['/admin/sucursales', /Editar/],
  ] as const) {
    if (path === '/admin/vehiculos') await login(page, path);
    else await page.goto(path);
    await page.locator('tbody tr').first().click();
    const panel = page.getByRole('dialog', { name: row });
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel, path).toBeHidden();
  }

  await page.locator('tbody tr').first().click();
  const panel = page.getByRole('dialog', { name: /Editar/ });
  await panel.getByLabel('Teléfono').fill('123');
  await page.keyboard.press('Escape');
  await expect(warning(page)).toBeVisible();
  await warning(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel('Teléfono')).toHaveValue('123');
  // The panel's own "Cancelar" is explicit: it does not ask.
  await panel.getByRole('button', { name: 'Cancelar' }).click();
  await expect(panel).toBeHidden();
  await expect(warning(page)).toBeHidden();
});
