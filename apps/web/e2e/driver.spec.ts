import { type APIRequestContext, type Page, expect, test } from '@playwright/test';
import {
  type DriverTrip,
  type PurchaseDetail,
  type TripPassenger,
  type TripPassengers,
} from '@boleteria/shared';

/** Demo users from the seed (apps/api/prisma/seed.ts). */
const PASSWORD = 'demo1234';
const API = '/api/v1';

async function token(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD } });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { accessToken: string }).accessToken;
}

async function get<T>(request: APIRequestContext, auth: string, path: string): Promise<T> {
  const res = await request.get(`${API}${path}`, { headers: { Authorization: `Bearer ${auth}` } });
  expect(res.ok()).toBe(true);
  return (await res.json()) as T;
}

/**
 * The seed leaves the demo driver a trip leaving about 45 minutes after it runs (boarding
 * open) with passengers at the first stop. Returns it and two of those passengers still to board.
 */
async function boardingTrip(request: APIRequestContext) {
  const driver = await token(request, 'conductor@demo.com');
  const trips = await get<DriverTrip[]>(request, driver, '/drivers/me/trips');
  for (const trip of trips) {
    const data = await get<TripPassengers>(request, driver, `/trips/${trip.id}/passengers`);
    const first = data.stops[0]!.stopOrder;
    const pending = data.passengers.filter(
      (p) => p.fromOrder === first && p.boardingStatus === 'PENDING',
    );
    if (data.closedReason === null && pending.length >= 2) {
      return { trip, data, pending: pending as [TripPassenger, TripPassenger, ...TripPassenger[]] };
    }
  }
  throw new Error('No demo trip with open boarding: run the seed again.');
}

/** QR content of a ticket, as the passenger's boarding pass shows it. */
async function qrOf(request: APIRequestContext, p: TripPassenger): Promise<string> {
  const admin = await token(request, 'admin@demo.com');
  const purchase = await get<PurchaseDetail>(request, admin, `/purchases/${p.purchaseCode}`);
  const ticket = purchase.tickets.find((t) => t.code === p.code);
  expect(ticket?.qr).toBeTruthy();
  return ticket!.qr!;
}

/** The manual field (QR link or ticket code) opens by itself when the browser has no camera. */
async function typeQr(page: Page, qr: string) {
  const button = page.getByRole('button', { name: 'Ingresar el código a mano' });
  const field = page.getByLabel('Código del boleto');
  // Without a camera the field replaces the button, maybe in the middle of the click.
  await expect(async () => {
    if (await button.isVisible()) await button.click({ timeout: 1_000 });
    await expect(field).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await field.fill(qr);
  await page.getByRole('button', { name: 'Validar' }).click();
}

async function loginAsDriver(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('conductor@demo.com');
  await page.getByLabel('Contraseña', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/driver$/);
}

test.use({ viewport: { width: 390, height: 844 } });

test('the driver boards a passenger by hand and undoes it', async ({ page, request }) => {
  const { trip, pending } = await boardingTrip(request);
  const passenger = pending[0];
  await loginAsDriver(page);

  await page.goto(`/driver/viajes/${trip.id}`);
  // Trip control links (the bottom bar has links with the same names, outside <main>).
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Escanear' })).toBeVisible();
  await main.getByRole('link', { name: 'Pasajeros' }).click();

  await expect(page.getByRole('tab', { name: /Suben/ })).toHaveAttribute('aria-selected', 'true');
  await page.getByLabel('Buscar por asiento, nombre o DNI').fill(passenger.docNumber!);
  const row = page.getByRole('listitem').filter({ hasText: passenger.docNumber! });
  await row.getByRole('button', { name: 'Subió' }).click();
  await expect(row.getByText('A bordo')).toBeVisible();

  await row.getByRole('button', { name: 'Deshacer' }).click();
  await expect(row.getByText('Pendiente')).toBeVisible();
});

test('the driver validates a QR and marks the passenger on board', async ({ page, request }) => {
  const { trip, pending } = await boardingTrip(request);
  const passenger = pending[1];
  const qr = await qrOf(request, passenger);
  await loginAsDriver(page);

  await page.goto(`/driver/viajes/${trip.id}/escanear`);
  await typeQr(page, qr);

  const verdict = page.getByRole('alert').filter({ hasText: 'Puede subir' });
  await expect(verdict).toContainText(String(passenger.seatNumber));
  await page.getByRole('button', { name: 'Marcar a bordo' }).click();
  await expect(page.getByText('A bordo', { exact: true })).toBeVisible();

  // The same QR again: it already boarded.
  await typeQr(page, qr);
  await expect(page.getByRole('alert').filter({ hasText: 'Ya embarcó' })).toBeVisible();

  // The short ticket code works as a fallback for the long QR link.
  await page.getByRole('button', { name: 'Escanear otro' }).click();
  await typeQr(page, passenger.code.toLowerCase());
  await expect(page.getByRole('alert').filter({ hasText: 'Ya embarcó' })).toBeVisible();

  await page.getByRole('button', { name: 'Escanear otro' }).click();
  await typeQr(page, 'TK-ZZZZZZ');
  await expect(page.getByRole('alert').filter({ hasText: 'Código no válido' })).toBeVisible();
});

test('without signal the driver boards from the saved list and it syncs when back', async ({
  page,
  context,
  request,
}) => {
  const { trip, pending } = await boardingTrip(request);
  const passenger = pending[0];
  const qr = await qrOf(request, passenger);
  const driver = await token(request, 'conductor@demo.com');
  const statusOnServer = async () =>
    (await get<TripPassengers>(request, driver, `/trips/${trip.id}/passengers`)).passengers.find(
      (p) => p.code === passenger.code,
    )?.boardingStatus;
  await loginAsDriver(page);

  await page.goto(`/driver/viajes/${trip.id}/escanear`);
  await expect(
    page
      .getByLabel('Código del boleto')
      .or(page.getByRole('button', { name: 'Ingresar el código a mano' })),
  ).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión.' })).toBeVisible();

  // The QR is checked against the saved list of the trip.
  await typeQr(page, qr);
  await expect(page.getByRole('alert').filter({ hasText: 'Puede subir' })).toBeVisible();
  await expect(page.getByText('Verificado sin conexión')).toBeVisible();
  await page.getByRole('button', { name: 'Marcar a bordo' }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 acción en cola' })).toBeVisible();
  expect(await statusOnServer()).toBe('PENDING');

  // Back online: the queue goes out by itself and the strip goes away.
  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: 'en cola' })).toBeHidden();
  await expect.poll(statusOnServer).toBe('BOARDED');
});
