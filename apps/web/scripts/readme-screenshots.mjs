// README images: the gallery in light and dark, and the demo GIF.
//   node apps/web/scripts/readme-screenshots.mjs [all|gallery|gif] [baseUrl]
// It buys tickets and boards passengers: use a seeded database that can be thrown away, such as
// boleteria_test. Run the API with NODE_ENV=test, so its rate limit does not stop the script.
// Writes to .github/readme and .github/media. Uses the installed Chrome, like the e2e tests.
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// Next already installs sharp: no need for a dependency of its own.
const sharp = createRequire(createRequire(import.meta.url).resolve('next'))('sharp');

const only = process.argv[2] ?? 'all';
const BASE = process.argv[3] ?? 'http://localhost:3001';
const GITHUB = join(dirname(fileURLToPath(import.meta.url)), '../../../.github');
const PASSWORD = 'demo1234';
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

if (!['all', 'gallery', 'gif'].includes(only)) {
  throw new Error('Usage: readme-screenshots.mjs [all|gallery|gif] [baseUrl]');
}
if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) {
  throw new Error('This script creates purchases: run it only against a local server.');
}

// ── Pages ────────────────────────────────────────────────────────────────

function tomorrow() {
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(new Date());
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

async function session(browser, theme, viewport, email, scale = viewport === PHONE ? 2 : 1) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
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

/** Waits for data, fonts and map tiles. */
async function settle(page) {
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
}

/** Saves the viewport, or `clip` of it. */
async function shot(page, name, clip) {
  await settle(page);
  await page.screenshot({ path: join(GITHUB, 'readme', `${name}.png`), clip });
  console.log(`${name}.png`);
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

// ── API ──────────────────────────────────────────────────────────────────

async function api(path, { token, method = 'GET', body } = {}) {
  const res = await fetch(`${BASE}/api/v1${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function tokenOf(email) {
  const body = { email, password: PASSWORD };
  return (await api('/auth/login', { method: 'POST', body })).accessToken;
}

/**
 * Traces the outbound L1 along the roads and saves it, so the maps show the real path. Goes
 * through the API like the editor does ("Trazar todo por rutas" + "Guardar trazado"), which
 * calls the OSRM server of the API's OSRM_URL.
 */
async function traceL1(token) {
  const lines = await api('/lines?limit=50', { token });
  const route = lines.data
    .find((l) => l.code === 'L1')
    .routes.find((r) => r.direction === 'OUTBOUND');
  const path = `/routes/${route.id}/path`;
  const { legs } = await api(`${path}/trace`, { token, method: 'POST', body: {} });
  await api(path, { token, method: 'PUT', body: { legs } });
  console.log(`L1 traced: ${legs.length} legs`);
}

/** The trip on its way that is closest to the middle of its stops. */
async function tripOnTheRoad(token) {
  const { data } = await api('/trips?status=IN_PROGRESS&limit=50', { token });
  const scored = await Promise.all(
    data.map(async ({ id }) => {
      const { stops } = await api(`/trips/${id}/timeline`, { token });
      const reached = stops.filter((s) => s.actualArrival || s.actualDeparture).length;
      return { id, score: Math.min(reached, stops.length - reached) };
    }),
  );
  scored.sort((a, b) => b.score - a.score);
  if (!scored[0]) throw new Error('No trip in progress: run the seed again.');
  return scored[0].id;
}

/** The trips of the demo driver that are boarding and have not left, soonest first. */
async function boardingTrips() {
  const token = await tokenOf('conductor@demo.com');
  const trips = [];
  for (const trip of await api('/drivers/me/trips', { token })) {
    if (trip.status !== 'SCHEDULED') continue;
    const { closedReason } = await api(`/trips/${trip.id}/passengers`, { token });
    // They come in order: once one is not boarding yet, the rest are not either.
    if (closedReason !== null) break;
    trips.push(trip);
  }
  return trips;
}

// ── Purchase, as in e2e/purchase.spec.ts ─────────────────────────────────

async function search(page, from, to, date) {
  await page.goto(BASE);
  await page.getByLabel('Sube en').fill(from);
  await page.getByRole('option', { name: new RegExp(from) }).click();
  await page.getByLabel('Baja en').fill(to);
  await page.getByRole('option', { name: new RegExp(to) }).click();
  await page.getByLabel('Fecha').fill(date);
}

async function chooseSeat(page) {
  await page
    .getByRole('button', { name: /^Asiento \d+, .*, libre$/ })
    .first()
    .click();
  await page.getByRole('button', { name: /, elegido$/ }).waitFor();
}

async function fillPassenger(page) {
  await page.getByRole('button', { name: 'Cargar pasajeros' }).click();
  await page.waitForURL(/\/checkout\/BL-[2-9A-Z]{6}$/);
  await page.getByLabel('Email', { exact: true }).fill('lucia@example.com');
  await page.getByLabel('Nombre', { exact: true }).fill('Lucía');
  await page.getByLabel('Apellido').fill('Fernández');
  await page.getByLabel('Número de documento').fill('30123456');
}

async function goToPayment(page) {
  await page.getByRole('button', { name: 'Ver el resumen' }).click();
  await page.waitForURL(/\/resumen$/);
  await page.getByLabel(/Leí y acepto las condiciones/).check();
  await page.getByRole('button', { name: 'Pagar con Mercado Pago' }).click();
  await page.waitForURL(/\/pago-de-prueba\//);
}

/** Pays in the simulator and opens the boarding pass. Returns the ticket code. */
async function payAndOpenTicket(page) {
  await page.getByRole('button', { name: 'Aprobar el pago' }).click();
  await page.getByRole('link', { name: 'Embarcar' }).first().click();
  await page.waitForURL(/\/boletos\/TK-[2-9A-Z]{6}$/);
  await page.getByText('Subí el brillo de la pantalla').waitFor();
  return /TK-[2-9A-Z]{6}/.exec(page.url())[0];
}

// ── Gallery ──────────────────────────────────────────────────────────────

async function gallery(browser) {
  const token = await tokenOf('admin@demo.com');
  await traceL1(token);
  const liveTrip = await tripOnTheRoad(token);
  const boarding = (await boardingTrips())[0];
  if (!boarding) throw new Error('No demo trip with open boarding: run the seed again.');

  const publicSite = async (theme) => {
    const { context, page } = await session(browser, theme, DESKTOP);
    await search(page, 'Terminal de Retiro', 'Terminal de Córdoba', tomorrow());
    await page.getByRole('button', { name: 'Buscar' }).click();
    await page.waitForURL(/\/buscar/);
    await shot(page, `results-${theme}`);
    await page.getByRole('link', { name: /Elegir el viaje de las 22:30/ }).click();
    await page.waitForURL(/\/asientos/);
    await shot(page, `seats-${theme}`);
    const seats = page.url();
    await context.close();

    // The ticket on a phone.
    const phone = await session(browser, theme, PHONE);
    await phone.page.goto(seats);
    await chooseSeat(phone.page);
    await fillPassenger(phone.page);
    await goToPayment(phone.page);
    await payAndOpenTicket(phone.page);
    await phone.page.evaluate(() => window.scrollTo(0, 0));
    await shot(phone.page, `ticket-${theme}`);
    await phone.context.close();
  };

  const backOffice = async (theme) => {
    const { context, page } = await session(browser, theme, DESKTOP, 'admin@demo.com');
    await page.goto(`${BASE}/admin`);
    await shot(page, `dashboard-${theme}`);
    await page.goto(`${BASE}/admin/viajes/${liveTrip}`);
    await page.getByRole('heading', { name: 'Seguimiento' }).scrollIntoViewIfNeeded();
    await settle(page);
    await page
      .getByRole('heading', { name: 'Seguimiento' })
      .evaluate((h) => window.scrollBy(0, h.getBoundingClientRect().top - 100));
    await shot(page, `trip-live-${theme}`);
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
  };

  const driverApp = async (theme) => {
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
    // The first card is the trip on its way, or the next one.
    const trip = await page.locator('main a[href^="/driver/viajes/"]').first().getAttribute('href');
    await page.goto(`${BASE}${trip}`);
    await shot(page, `driver-trip-${theme}`);
    await page.goto(`${BASE}/driver/viajes/${boarding.id}/pasajeros`);
    await shot(page, `driver-passengers-${theme}`);
    await context.close();
  };

  const jobs = [publicSite, backOffice, driverApp].flatMap((job) => [
    () => job('light'),
    () => job('dark'),
  ]);
  // Three at a time: more would only slow down the server.
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  };
  await Promise.all([next(), next(), next()]);
}

// ── GIF: one ticket, from the search to the seat ─────────────────────────

const GIF = { width: 900, height: 600, caption: 44 };

/** A boarding trip with a free seat all the way, and five minutes to buy it before it leaves. */
async function tripToSell() {
  const token = await tokenOf('admin@demo.com');
  for (const trip of await boardingTrips()) {
    if (+new Date(trip.departureAt) < Date.now() + 5 * 60_000) continue;
    const { stops } = await api(`/trips/${trip.id}`, { token });
    const { seats } = await api(`/trips/${trip.id}/seats?from=1&to=${stops.length}`);
    if (seats.some((s) => s.state === 'FREE')) return { trip, stops };
  }
  throw new Error('No boarding trip with free seats: try again in a while.');
}

async function gif(browser) {
  const { trip, stops } = await tripToSell();
  const phone = { width: 400, height: 667 };
  const [{ page: buyer }, { page: driver }, { page: office }] = await Promise.all([
    session(browser, 'light', phone, undefined, 2),
    session(browser, 'light', phone, 'conductor@demo.com', 2),
    session(browser, 'light', { width: 1280, height: 791 }, 'admin@demo.com'),
  ]);
  const frames = [];
  const frame = async (page, caption, delay = 2200) => {
    await settle(page);
    const image = await sharp(await page.screenshot())
      .resize({
        width: GIF.width,
        height: GIF.height - GIF.caption,
        fit: 'contain',
        background: '#dfe3ea',
      })
      .toBuffer();
    const text = Buffer.from(
      `<svg width="${GIF.width}" height="${GIF.caption}"><rect width="100%" height="100%" fill="#0e3a6b"/><text x="50%" y="28" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="18" font-weight="600" fill="#fff">${caption}</text></svg>`,
    );
    frames.push({
      delay,
      image: await sharp({
        create: { width: GIF.width, height: GIF.height, channels: 3, background: '#0e3a6b' },
      })
        .composite([
          { input: text, top: 0, left: 0 },
          { input: image, top: GIF.caption, left: 0 },
        ])
        .png()
        .toBuffer(),
    });
  };

  await search(buyer, stops[0].stopName, stops.at(-1).stopName, trip.serviceDate);
  await frame(buyer, 'Passenger: searches for a trip');
  await buyer.getByRole('button', { name: 'Buscar' }).click();
  await buyer.waitForURL(/\/buscar/);
  const result = buyer.locator(`a[href*="${trip.id}"]`).first();
  await result.waitFor();
  await result.evaluate((a) => a.scrollIntoView({ block: 'center' }));
  await frame(buyer, 'Passenger: compares times, seats and prices');
  await result.click();
  await buyer.waitForURL(/\/asientos/);
  await chooseSeat(buyer);
  await buyer
    .getByRole('button', { name: /, elegido$/ })
    .evaluate((b) => b.scrollIntoView({ block: 'center' }));
  await frame(buyer, 'Passenger: picks a seat');
  await fillPassenger(buyer);
  await goToPayment(buyer);
  await frame(buyer, 'Passenger: pays (local payment simulator)');
  const code = await payAndOpenTicket(buyer);
  await frame(buyer, 'Passenger: gets the ticket with its QR');

  // The back office is open before boarding and is never reloaded.
  await office.goto(`${BASE}/admin/viajes/${trip.id}`);
  const row = office.getByRole('row').filter({ hasText: 'Lucía' });
  await row.waitFor();
  await settle(office);
  await row.evaluate((r) => r.scrollIntoView({ block: 'center' }));
  await frame(office, 'Back office: the passenger is on the list');

  await driver.goto(`${BASE}/driver/viajes/${trip.id}/escanear`);
  // Without a camera the field opens on its own, maybe in the middle of the click.
  const field = driver.getByLabel('Código del boleto');
  const byHand = driver.getByRole('button', { name: 'Ingresar el código a mano' });
  await field.or(byHand).first().waitFor();
  if (!(await field.isVisible())) await byHand.click({ timeout: 3_000 }).catch(() => {});
  await field.fill(code);
  await driver.getByRole('button', { name: 'Validar' }).click();
  await driver.getByRole('alert').filter({ hasText: 'Puede subir' }).waitFor();
  await frame(driver, 'Driver: checks the ticket');
  await driver.getByRole('button', { name: 'Marcar a bordo' }).click();
  await driver.getByText('A bordo', { exact: true }).waitFor();

  await row.getByText('A bordo').waitFor();
  await frame(office, 'Back office: on board, without reloading', 3500);

  const info = await sharp(
    frames.map((f) => f.image),
    { join: { animated: true } },
  )
    .gif({ delay: frames.map((f) => f.delay), loop: 0, effort: 10, dither: 0 })
    .toFile(join(GITHUB, 'media', 'demo.gif'));
  console.log(`demo.gif: ${frames.length} frames, ${Math.round(info.size / 1024)} KB`);
}

async function main() {
  await mkdir(join(GITHUB, 'readme'), { recursive: true });
  await mkdir(join(GITHUB, 'media'), { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    if (only !== 'gif') await gallery(browser);
    if (only !== 'gallery') await gif(browser);
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
