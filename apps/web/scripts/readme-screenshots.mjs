// README screenshots, in light and dark (pnpm dev running, database seeded).
//   node apps/web/scripts/readme-screenshots.mjs [baseUrl]
// Writes PNGs to .github/readme/. Uses the installed Chrome, like the e2e tests.
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const BASE = process.argv[2] ?? 'http://localhost:3001';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../../../.github/readme');
const PASSWORD = 'demo1234';
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

function tomorrow() {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function session(browser, theme, viewport, email) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: viewport === PHONE ? 2 : 1,
    locale: 'es-AR',
    timezoneId: 'America/Argentina/Buenos_Aires',
    colorScheme: theme,
  });
  await context.addInitScript((t) => localStorage.setItem('boleteria:theme', t), theme);
  const page = await context.newPage();
  if (email) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  }
  return { context, page };
}

/** Waits for data and fonts, then saves the viewport. */
async function shot(page, name) {
  await page.waitForLoadState('networkidle');
  await page
    .locator('[aria-busy="true"]')
    .first()
    .waitFor({ state: 'detached' })
    .catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // The Next dev badge is not part of the app.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  console.log(`${name}.png`);
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });

  for (const theme of ['light', 'dark']) {
    // Public site: results and seat map.
    {
      const { context, page } = await session(browser, theme, DESKTOP);
      await page.goto(BASE);
      await page.getByLabel('Sube en').fill('Retiro');
      await page.getByRole('option', { name: /Terminal de Retiro/ }).click();
      await page.getByLabel('Baja en').fill('Córdoba');
      await page.getByRole('option', { name: /Terminal de Córdoba/ }).click();
      await page.getByLabel('Fecha').fill(tomorrow());
      await page.getByRole('button', { name: 'Buscar' }).click();
      await page.waitForURL(/\/buscar/);
      await shot(page, `results-${theme}`);
      await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();
      await page.waitForURL(/\/asientos/);
      await shot(page, `seats-${theme}`);
      await context.close();
    }

    // Back office: dashboard and a line with its route map.
    {
      const { context, page } = await session(browser, theme, DESKTOP, 'admin@demo.com');
      await page.goto(`${BASE}/admin`);
      await shot(page, `dashboard-${theme}`);
      await page.goto(`${BASE}/admin/lineas`);
      await page.getByRole('row').nth(1).click();
      await page.waitForURL(/\/admin\/lineas\/[0-9a-f-]{36}/);
      await page
        .locator('.leaflet-tile-loaded')
        .first()
        .waitFor()
        .catch(() => {});
      await shot(page, `line-map-${theme}`);
      await context.close();
    }

    // Driver app on a phone: today, the trip and its passengers.
    {
      const { context, page } = await session(browser, theme, PHONE, 'conductor@demo.com');
      await page.goto(`${BASE}/driver`);
      await shot(page, `driver-today-${theme}`);
      // The first card is today's trip.
      const trip = await page
        .locator('main a[href^="/driver/viajes/"]')
        .first()
        .getAttribute('href');
      await page.goto(`${BASE}${trip}`);
      await shot(page, `driver-trip-${theme}`);
      await page.goto(`${BASE}${trip}/pasajeros`);
      await shot(page, `driver-passengers-${theme}`);
      await context.close();
    }
  }
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
