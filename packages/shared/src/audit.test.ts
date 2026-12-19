import { describe, expect, it } from 'vitest';
import { diffOf, listAuditLogsQuerySchema } from './audit';

describe('diffOf', () => {
  const before = {
    name: 'Centro',
    active: true,
    price: '1500.00',
    at: new Date('2026-12-01T10:00:00Z'),
    seats: ['1A'],
  };

  it('keeps only the changed fields, as JSON values', () => {
    expect(
      diffOf(before, { name: 'Norte', active: true, at: new Date('2026-12-02T10:00:00Z') }, [
        'name',
        'active',
        'at',
      ]),
    ).toEqual({
      name: ['Centro', 'Norte'],
      at: ['2026-12-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z'],
    });
  });

  it('skips fields the update left out and compares numbers by text', () => {
    expect(diffOf(before, { price: 1500 as unknown as string }, ['name', 'price'])).toBeNull();
  });

  it('compares arrays by value and turns undefined into null', () => {
    expect(diffOf(before, { seats: ['1A'] }, ['seats'])).toBeNull();
    expect(diffOf(before, { seats: undefined }, ['seats'])).toEqual({ seats: [['1A'], null] });
  });
});

describe('listAuditLogsQuerySchema', () => {
  it('rejects unknown codes', () => {
    expect(listAuditLogsQuerySchema.safeParse({ action: 'HACKED' }).success).toBe(false);
    expect(listAuditLogsQuerySchema.parse({ entity: 'trips' })).toMatchObject({
      entity: 'trips',
      page: 1,
    });
  });
});
