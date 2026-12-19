import { describe, expect, it } from 'vitest';
import { isOnTime, occupancyOf, resolveRange, salesQuerySchema, toPercent } from './reports';

describe('resolveRange', () => {
  it('defaults to the last 30 days up to today', () => {
    expect(resolveRange({}, '2026-12-18')).toEqual({ from: '2026-11-19', to: '2026-12-18' });
  });

  it('fills the missing end from the other one', () => {
    expect(resolveRange({ from: '2026-12-01' }, '2026-12-18')).toEqual({
      from: '2026-12-01',
      to: '2026-12-30',
    });
    expect(resolveRange({ to: '2026-12-10' })).toEqual({ from: '2026-11-11', to: '2026-12-10' });
  });
});

describe('report ranges', () => {
  it('accepts up to 366 days and defaults to grouping by day', () => {
    const q = salesQuerySchema.parse({ from: '2026-01-01', to: '2027-01-01' });
    expect(q.groupBy).toBe('day');
  });

  it('rejects a reversed or too long range', () => {
    expect(salesQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success).toBe(
      false,
    );
    expect(salesQuerySchema.safeParse({ from: '2026-01-01', to: '2027-01-02' }).success).toBe(
      false,
    );
  });
});

describe('occupancyOf', () => {
  it('weighs every segment and keeps the peak', () => {
    // 40 seats, 3 segments: 20, 40 and 10 on board.
    const o = occupancyOf(40, [20, 40, 10]);
    expect(o.average).toBeCloseTo(70 / 120);
    expect(o.peak).toBe(1);
    expect(toPercent(o.average)).toBe(58);
  });

  it('is zero without capacity or segments', () => {
    expect(occupancyOf(0, [1])).toEqual({ average: 0, peak: 0 });
    expect(occupancyOf(44, [])).toEqual({ average: 0, peak: 0 });
  });
});

describe('isOnTime', () => {
  it('tolerates up to five minutes', () => {
    expect(isOnTime(5)).toBe(true);
    expect(isOnTime(6)).toBe(false);
  });
});
