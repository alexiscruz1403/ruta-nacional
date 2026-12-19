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
  // Outside the test runner Playwright waits forever by default.
  page.setDefaultTimeout(30_000);
  if (email) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  }
  return { context, page };
}

/** Waits for data, fonts and map tiles, then saves the viewport (or `clip` of it). */
async function shot(page, name, clip) {
  await page.waitForLoadState('networkidle');
  await page
    .locator('[aria-busy="true"]')
    .first()
    .waitFor({ state: 'detached' })
    .catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page
    .waitForFunction(
      () => document.querySelectorAll('.leaflet-tile:not(.leaflet-tile-loaded)').length === 0,
      null,
      { timeout: 15_000 },
    )
    .catch(() => {});
  // The Next dev badge is not part of the app.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(OUT, `${name}.png`), clip });
  console.log(`${name}.png`);
}

/**
 * Traces the outbound L1 along the roads and saves it, so the maps show the real path. Goes
 * through the API like the editor does ("Trazar todo por rutas" + "Guardar trazado"), which
 * calls the OSRM server of the API's OSRM_URL.
 */
async function traceL1() {
  const api = (path, init = {}) =>
    fetch(`${BASE}/api/v1${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...init.headers },
    });
  const login = await api('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: 'admin@demo.com', password: PASSWORD }),
  });
  const auth = { authorization: `Bearer ${(await login.json()).accessToken}` };
  const lines = await (await api('/lines?limit=50', { headers: auth })).json();
  const route = lines.data
    .find((l) => l.code === 'L1')
    .routes.find((r) => r.direction === 'OUTBOUND');
  const traced = await api(`/routes/${route.id}/path/trace`, {
    method: 'POST',
    headers: auth,
    body: '{}',
  });
  if (!traced.ok) {
    throw new Error(
      `Could not trace L1 (${traced.status}): is OSRM reachable from the API? ${await traced.text()}`,
    );
  }
  const { legs } = await traced.json();
  const saved = await api(`/routes/${route.id}/path`, {
    method: 'PUT',
    headers: auth,
    body: JSON.stringify({ legs }),
  });
  if (!saved.ok) throw new Error(`Could not save the L1 path (${saved.status})`);
  console.log(`L1 traced: ${legs.length} legs`);
}

/** The synthetic event Chromium fires when the app can be installed (see e2e/install-prompt.ts). */
async function offerInstall(page) {
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => {},
      userChoice: Promise.resolve({ outcome: 'dismissed' }),
    });
    window.dispatchEvent(event);
  });
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await traceL1();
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
      // The path editor with one leg chosen: its waypoints become handles.
      await page.getByRole('button', { name: 'Editar trazado' }).click();
      await page.getByRole('button', { name: /^4\. / }).click();
      await page.getByRole('heading', { name: 'Trazado del recorrido' }).scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, 120));
      await shot(page, `route-path-editor-${theme}`);
      await context.close();
    }

    // Driver app on a phone: today, the trip and its passengers.
    {
      const { context, page } = await session(browser, theme, PHONE, 'conductor@demo.com');
      await page.goto(`${BASE}/driver`);
      await shot(page, `driver-today-${theme}`);
      await offerInstall(page);
      await page.getByTestId('install-banner').waitFor();
      // Header and banner only: the trips below change with the time of day.
      const box = await page.getByTestId('install-banner').boundingBox();
      await shot(page, `driver-install-${theme}`, {
        x: 0,
        y: 0,
        width: PHONE.width,
        height: Math.ceil(box.y + box.height + 16),
      });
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
