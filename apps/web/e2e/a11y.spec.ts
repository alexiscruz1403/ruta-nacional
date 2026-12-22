import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';
import { offerInstall } from './install-prompt';

/**
 * Accessibility sweep (docs/DESIGN.md §9): the key screens of each surface, in both themes,
 * with no serious or critical axe violations of WCAG 2.1 A and AA.
 */

const PASSWORD = 'demo1234';
const THEMES = ['light', 'dark'] as const;

function tomorrow(): string {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function login(page: Page, email: string, next: string) {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[?]/g, '\\?')}$`));
}

/** Runs axe once the screen finished loading; fails with a readable list of what broke. */
async function expectAccessible(page: Page, screen: string) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  // DESIGN §9 checks axe does not make: skip link, focusable main and one h1 per screen.
  await expect(page.locator('main#contenido[tabindex="-1"]'), screen).toBeVisible();
  await expect(page.locator('a[href="#contenido"]'), screen).toHaveCount(1);
  await expect(page.locator('h1'), `${screen}: one h1`).toHaveCount(1);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => ({
      rule: v.id,
      help: v.help,
      nodes: v.nodes.slice(0, 5).map((n) => `${n.target.join(' ')}: ${n.failureSummary ?? ''}`),
    }));
  expect(serious, `${screen}: ${JSON.stringify(serious, null, 2)}`).toEqual([]);
}

/** Visits each path and audits it. */
async function sweep(page: Page, paths: string[]) {
  for (const path of paths) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
}

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('boleteria:theme', t), theme);
    });

    test('install banner of the public site and the back office', async ({ page }) => {
      await page.goto('/');
      await offerInstall(page);
      await expect(page.getByTestId('install-banner')).toBeVisible();
      await expectAccessible(page, '/ with the install banner');
      await login(page, 'admin@demo.com', '/admin');
      await offerInstall(page);
      await expect(page.getByTestId('install-banner')).toBeVisible();
      await expectAccessible(page, '/admin with the install banner');
    });

    test('public site: search, seats and passengers', async ({ page }) => {
      await sweep(page, ['/', '/login', '/registro']);

      await page.goto('/');
      await page.getByLabel('Sube en').fill('Retiro');
      await page.getByRole('option', { name: /Terminal de Retiro/ }).click();
      await page.getByLabel('Baja en').fill('Córdoba');
      await page.getByRole('option', { name: /Terminal de Córdoba/ }).click();
      await page.getByLabel('Fecha').fill(tomorrow());
      await page.getByRole('button', { name: 'Buscar' }).click();
      await expect(page).toHaveURL(/\/buscar/);
      await expectAccessible(page, 'results');

      await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();
      await expect(page).toHaveURL(/\/asientos/);
      await expectAccessible(page, 'seats');

      await page
        .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
        .first()
        .click();
      await page.getByRole('button', { name: 'Cargar pasajeros' }).click();
      await expect(page).toHaveURL(/\/checkout\/BL-[2-9A-Z]{6}$/);
      await expectAccessible(page, 'checkout');
    });

    test('customer account', async ({ page }) => {
      await login(page, 'cliente@demo.com', '/cuenta');
      await expectAccessible(page, '/cuenta');
      await page.getByRole('row').filter({ hasText: 'Pagada' }).first().click();
      await expect(page).toHaveURL(/\/cuenta\/compras\/BL-/);
      await expectAccessible(page, 'purchase detail');
    });

    test('backoffice', async ({ page }) => {
      // Thirteen screens: about 45 s on a free machine, over the default limit on a busy one.
      test.setTimeout(120_000);
      await login(page, 'admin@demo.com', '/admin');
      await expectAccessible(page, '/admin');
      await sweep(page, [
        '/admin/ventanilla',
        '/admin/compras',
        '/admin/viajes',
        '/admin/horarios',
        '/admin/lineas',
        '/admin/paradas',
        '/admin/vehiculos',
        '/admin/incidencias',
        '/admin/reportes',
        '/admin/usuarios',
        '/admin/auditoria',
      ]);
      await page.goto('/admin/viajes');
      await page.getByRole('row').nth(1).click();
      await expect(page).toHaveURL(/\/admin\/viajes\/[0-9a-f-]{36}/);
      await expectAccessible(page, 'trip detail');
    });

    test('driver app', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await login(page, 'conductor@demo.com', '/driver');
      // With the install banner showing.
      await offerInstall(page);
      await expect(page.getByTestId('install-banner')).toBeVisible();
      await expectAccessible(page, '/driver');
      const trip = await page.getByRole('link', { name: 'Escanear' }).first().getAttribute('href');
      const base = trip!.replace(/\/escanear$/, '');
      await sweep(page, [base, `${base}/pasajeros`, `${base}/escanear`, `${base}/incidencia`]);
    });
  });
}
