import { describe, expect, it } from 'vitest';
import { licenseStatus } from './drivers';
import { daysBetween } from './time';
import { lineCodeSchema } from './lines';
import { numberSeats, seatLayoutInputSchema, validateLayoutCells } from './seat-layouts';
import { normalizePlate, plateSchema } from './vehicles';

describe('numberSeats', () => {
  it('numbers in reading order: deck, row, column', () => {
    const numbered = numberSeats([
      { deck: 2, row: 1, col: 1, seatType: 'CAMA' },
      { deck: 1, row: 2, col: 1, seatType: 'SEMI_CAMA' },
      { deck: 1, row: 1, col: 4, seatType: 'SEMI_CAMA' },
      { deck: 1, row: 1, col: 1, seatType: 'ESPECIAL' },
    ] as const);
    expect(numbered.map((s) => [s.deck, s.row, s.col, s.seatNumber])).toEqual([
      [1, 1, 1, 1],
      [1, 1, 4, 2],
      [1, 2, 1, 3],
      [2, 1, 1, 4],
    ]);
  });
});

describe('validateLayoutCells', () => {
  const size = [{ rows: 2, cols: 2 }];

  it('accepts cells inside the grid', () => {
    expect(validateLayoutCells(size, [{ deck: 1, row: 2, col: 2, seatType: 'CAMA' }])).toEqual([]);
  });

  it('rejects cells outside the grid, duplicates and an empty plan', () => {
    const cell = { deck: 1, row: 1, col: 1, seatType: 'CAMA' } as const;
    expect(validateLayoutCells(size, [{ ...cell, row: 3 }])[0]?.message).toMatch(/fuera/);
    expect(validateLayoutCells(size, [cell, cell])[0]?.message).toMatch(/misma posición/);
    expect(validateLayoutCells(size, [])[0]?.message).toMatch(/al menos un asiento/);
  });

  it('checks each cell against the size of its own deck', () => {
    const decks = [
      { rows: 2, cols: 4 },
      { rows: 2, cols: 5 },
    ];
    expect(validateLayoutCells(decks, [{ deck: 2, row: 1, col: 5, seatType: 'CAMA' }])).toEqual([]);
    expect(
      validateLayoutCells(decks, [{ deck: 1, row: 1, col: 5, seatType: 'CAMA' }])[0]?.message,
    ).toMatch(/fuera/);
    expect(
      validateLayoutCells(decks, [{ deck: 3, row: 1, col: 1, seatType: 'CAMA' }])[0]?.message,
    ).toMatch(/fuera/);
  });

  it('runs inside the input schema', () => {
    const result = seatLayoutInputSchema.safeParse({
      name: 'Chico',
      decks: [{ rows: 1, cols: 1 }],
      seats: [{ deck: 1, row: 1, col: 2, seatType: 'CAMA' }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['seats', 0]);
  });
});

describe('plates and line codes', () => {
  it('normalizes plates', () => {
    expect(normalizePlate(' ab 123-cd ')).toBe('AB123CD');
    expect(plateSchema.parse('abc 123')).toBe('ABC123');
    expect(plateSchema.safeParse('A1').success).toBe(false);
  });

  it('normalizes line codes', () => {
    expect(lineCodeSchema.parse(' l 1 ')).toBe('L1');
    expect(lineCodeSchema.safeParse('L/1').success).toBe(false);
  });
});

describe('licenseStatus', () => {
  const today = '2026-12-14';

  it('counts days between calendar dates', () => {
    expect(daysBetween('2026-12-14', '2027-01-13')).toBe(30);
  });

  it('flags expired, expiring and missing licenses', () => {
    expect(licenseStatus('2026-12-13', today)).toBe('expired');
    expect(licenseStatus('2026-12-14', today)).toBe('expiring');
    expect(licenseStatus('2027-02-11', today)).toBe('expiring');
    expect(licenseStatus('2027-02-12', today)).toBe('ok');
    expect(licenseStatus(null, today)).toBe('missing');
  });
});
