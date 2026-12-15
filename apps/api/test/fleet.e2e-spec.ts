import { type Role, type SeatCell } from '@boleteria/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { type LoggedIn, type TestContext, createTestApp, loginAs, resetDatabase } from './fixtures';

const API = '/api/v1';

/** `rows` x `cols` grid with an aisle in column 3, every seat semicama. */
function grid(rows: number, cols = 5, deck = 1): SeatCell[] {
  const cells: SeatCell[] = [];
  for (let row = 1; row <= rows; row++) {
    for (let col = 1; col <= cols; col++) {
      if (col !== 3) cells.push({ deck, row, col, seatType: 'SEMI_CAMA' });
    }
  }
  return cells;
}

const layoutBody = (rows: number) => ({
  name: `Semicama ${rows * 4}`,
  decks: [{ rows, cols: 5 }],
  seats: grid(rows),
});

describe('Fleet (e2e)', () => {
  let ctx: TestContext;
  let as: Record<Role, LoggedIn & { id: string }>;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  beforeEach(async () => {
    await resetDatabase(ctx.prisma);
    as = {
      ADMIN: await loginAs(ctx, 'ADMIN'),
      OPERATOR: await loginAs(ctx, 'OPERATOR'),
      SELLER: await loginAs(ctx, 'SELLER'),
      DRIVER: await loginAs(ctx, 'DRIVER'),
      CUSTOMER: await loginAs(ctx, 'CUSTOMER'),
    };
  });

  afterAll(async () => {
    await ctx.app.close();
  });

  async function createLayout(rows = 11): Promise<string> {
    const res = await ctx.http
      .post(`${API}/seat-layouts`)
      .set(as.OPERATOR.auth)
      .send(layoutBody(rows))
      .expect(201);
    return res.body.id as string;
  }

  const vehicle = (layoutId: string) => ({
    plate: 'ab 123 cd',
    internalNumber: '101',
    brand: 'Mercedes-Benz',
    model: 'O500 RSD',
    year: 2022,
    layoutId,
  });

  describe('permissions (SPEC §4)', () => {
    const cases: [string, Role[]][] = [
      ['/seat-layouts', ['ADMIN', 'OPERATOR']],
      ['/vehicles', ['ADMIN', 'OPERATOR', 'SELLER']],
      ['/drivers', ['ADMIN', 'OPERATOR']],
    ];

    it.each(cases)('GET %s is limited to %j', async (path, allowed) => {
      for (const role of Object.keys(as) as Role[]) {
        const res = await ctx.http.get(`${API}${path}`).set(as[role].auth);
        expect([role, res.status]).toEqual([role, allowed.includes(role) ? 200 : 403]);
      }
      await ctx.http.get(`${API}${path}`).expect(401);
    });

    it('sellers cannot write the fleet', async () => {
      await ctx.http.post(`${API}/vehicles`).set(as.SELLER.auth).send({}).expect(403);
      await ctx.http.post(`${API}/seat-layouts`).set(as.SELLER.auth).send({}).expect(403);
      await ctx.http.post(`${API}/drivers`).set(as.SELLER.auth).send({}).expect(403);
    });
  });

  describe('seat layouts', () => {
    it('numbers the seats in reading order and derives the capacity', async () => {
      const id = await createLayout(11);
      const res = await ctx.http.get(`${API}/seat-layouts/${id}`).set(as.ADMIN.auth).expect(200);
      expect(res.body.capacity).toBe(44);
      expect(res.body.seats[0]).toMatchObject({ seatNumber: 1, row: 1, col: 1 });
      expect(res.body.seats[2]).toMatchObject({ seatNumber: 3, row: 1, col: 4 });
      expect(res.body.seats.at(-1)).toMatchObject({ seatNumber: 44, row: 11, col: 5 });
    });

    it('rejects cells outside the grid with the path of the cell', async () => {
      const res = await ctx.http
        .post(`${API}/seat-layouts`)
        .set(as.ADMIN.auth)
        .send({ ...layoutBody(2), decks: [{ rows: 1, cols: 5 }] })
        .expect(400);
      expect(res.body.details[0].path).toEqual(['seats', 4]);
    });

    it('keeps a different size for each deck', async () => {
      const res = await ctx.http
        .post(`${API}/seat-layouts`)
        .set(as.OPERATOR.auth)
        .send({
          name: 'Doble piso mixto',
          decks: [
            { rows: 2, cols: 4 },
            { rows: 3, cols: 5 },
          ],
          seats: [...grid(2, 4, 1), ...grid(3, 5, 2)],
        })
        .expect(201);
      expect(res.body.decks).toEqual([
        { rows: 2, cols: 4 },
        { rows: 3, cols: 5 },
      ]);
      expect(res.body.capacity).toBe(6 + 12);
      expect(res.body.seats.find((s: SeatCell) => s.deck === 2)).toMatchObject({ seatNumber: 7 });
    });

    it('updates the capacity of the vehicles that use the plan', async () => {
      const id = await createLayout(11);
      const v = await ctx.http
        .post(`${API}/vehicles`)
        .set(as.OPERATOR.auth)
        .send(vehicle(id))
        .expect(201);
      expect(v.body.capacity).toBe(44);

      await ctx.http
        .put(`${API}/seat-layouts/${id}`)
        .set(as.OPERATOR.auth)
        .send(layoutBody(12))
        .expect(200);
      const after = await ctx.http
        .get(`${API}/vehicles/${v.body.id}`)
        .set(as.SELLER.auth)
        .expect(200);
      expect(after.body.capacity).toBe(48);
    });

    it('does not delete a plan in use', async () => {
      const id = await createLayout();
      await ctx.http.post(`${API}/vehicles`).set(as.ADMIN.auth).send(vehicle(id)).expect(201);
      const res = await ctx.http.delete(`${API}/seat-layouts/${id}`).set(as.ADMIN.auth).expect(409);
      expect(res.body.message).toMatch(/1 vehículo/);

      const unused = await createLayout(2);
      await ctx.http.delete(`${API}/seat-layouts/${unused}`).set(as.ADMIN.auth).expect(204);
    });
  });

  describe('vehicles', () => {
    it('normalizes the plate and rejects a repeated one', async () => {
      const id = await createLayout();
      const res = await ctx.http
        .post(`${API}/vehicles`)
        .set(as.ADMIN.auth)
        .send(vehicle(id))
        .expect(201);
      expect(res.body).toMatchObject({
        plate: 'AB123CD',
        layoutName: 'Semicama 44',
        status: 'ACTIVE',
      });

      const dup = await ctx.http
        .post(`${API}/vehicles`)
        .set(as.ADMIN.auth)
        .send({ ...vehicle(id), plate: 'AB-123-CD' })
        .expect(409);
      expect(dup.body.message).toBe('Ya existe un vehículo con esa patente.');
    });

    it('filters by status and soft deletes', async () => {
      const id = await createLayout();
      const v = await ctx.http
        .post(`${API}/vehicles`)
        .set(as.ADMIN.auth)
        .send(vehicle(id))
        .expect(201);
      await ctx.http.delete(`${API}/vehicles/${v.body.id}`).set(as.OPERATOR.auth).expect(204);

      const inactive = await ctx.http
        .get(`${API}/vehicles?status=INACTIVE`)
        .set(as.ADMIN.auth)
        .expect(200);
      expect(inactive.body.data.map((x: { id: string }) => x.id)).toEqual([v.body.id]);
      const active = await ctx.http
        .get(`${API}/vehicles?status=ACTIVE`)
        .set(as.ADMIN.auth)
        .expect(200);
      expect(active.body.meta.total).toBe(0);
    });

    it('requires an existing plan', async () => {
      const res = await ctx.http
        .post(`${API}/vehicles`)
        .set(as.ADMIN.auth)
        .send(vehicle('00000000-0000-4000-8000-000000000000'))
        .expect(400);
      expect(res.body.details[0].path).toEqual(['layoutId']);
    });

    it('rejects a photo that was never uploaded', async () => {
      const id = await createLayout();
      await ctx.http
        .post(`${API}/vehicles`)
        .set(as.ADMIN.auth)
        .send({ ...vehicle(id), photoFileId: '00000000-0000-4000-8000-000000000000' })
        .expect(400);
    });
  });

  describe('drivers', () => {
    const driver = {
      fullName: 'Héctor Medina',
      email: 'hector@test.com',
      password: 'secreto-123',
      docNumber: '28111222',
      phone: '',
      licenseNumber: 'C-12345',
      licenseCategory: 'D2',
      licenseExpiresAt: '2030-01-31',
    };

    it('operations create a driver with its license', async () => {
      const res = await ctx.http
        .post(`${API}/drivers`)
        .set(as.OPERATOR.auth)
        .send(driver)
        .expect(201);
      expect(res.body).toMatchObject({
        fullName: 'Héctor Medina',
        licenseStatus: 'ok',
        profile: { licenseNumber: 'C-12345', licenseExpiresAt: '2030-01-31' },
      });
      const user = await ctx.prisma.user.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(user.role).toBe('DRIVER');

      await ctx.http
        .post(`${API}/drivers`)
        .set(as.OPERATOR.auth)
        .send({ ...driver, email: 'otro@test.com' })
        .expect(409);
    });

    it('lists drivers with the license status and counts the expired ones', async () => {
      await ctx.http
        .put(`${API}/users/${as.DRIVER.id}/driver-profile`)
        .set(as.OPERATOR.auth)
        .send({ licenseNumber: 'V-1', licenseExpiresAt: '2020-05-01' })
        .expect(200);
      await ctx.http.post(`${API}/drivers`).set(as.ADMIN.auth).send(driver).expect(201);

      const all = await ctx.http.get(`${API}/drivers`).set(as.OPERATOR.auth).expect(200);
      expect(all.body.meta.total).toBe(2);
      expect(all.body.expiredCount).toBe(1);

      const expired = await ctx.http
        .get(`${API}/drivers?license=expired`)
        .set(as.OPERATOR.auth)
        .expect(200);
      expect(expired.body.data).toEqual([
        expect.objectContaining({ id: as.DRIVER.id, licenseStatus: 'expired' }),
      ]);
    });

    it('only drivers have a license', async () => {
      await ctx.http
        .put(`${API}/users/${as.SELLER.id}/driver-profile`)
        .set(as.ADMIN.auth)
        .send({ licenseNumber: 'X-1', licenseExpiresAt: '2030-01-01' })
        .expect(400);
    });

    it('validates the expiry date', async () => {
      const res = await ctx.http
        .put(`${API}/users/${as.DRIVER.id}/driver-profile`)
        .set(as.ADMIN.auth)
        .send({ licenseNumber: 'X-1', licenseExpiresAt: '31/01/2030' })
        .expect(400);
      expect(res.body.details[0].path).toEqual(['licenseExpiresAt']);
    });
  });
});
