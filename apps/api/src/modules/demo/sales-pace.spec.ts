import { describe, expect, it } from 'vitest';
import { timeInBuenosAires } from '@boleteria/shared';
import { hourInBuenosAires, isBoxOfficeOpen, onlinePace, soldShare } from './sales-pace';

const at = (iso: string) => new Date(iso);

describe('sales pace', () => {
  it('reads the hour of Argentina', () => {
    for (let h = 0; h < 24; h++) {
      const date = new Date(Date.UTC(2026, 6, 1, h, 30));
      expect(hourInBuenosAires(date)).toBe(Number(timeInBuenosAires(date).slice(0, 2)));
    }
  });

  it('opens the box office from 8 to 21', () => {
    expect(isBoxOfficeOpen(at('2026-12-23T10:59:00Z'))).toBe(false);
    expect(isBoxOfficeOpen(at('2026-12-23T11:00:00Z'))).toBe(true);
    expect(isBoxOfficeOpen(at('2026-12-23T23:59:00Z'))).toBe(true);
    expect(isBoxOfficeOpen(at('2026-12-24T00:00:00Z'))).toBe(false);
  });

  it('sells more online in the evening than before dawn, and never stops', () => {
    expect(onlinePace(at('2026-12-23T22:00:00Z'))).toBeGreaterThan(
      onlinePace(at('2026-12-23T06:00:00Z')) * 5,
    );
    for (let h = 0; h < 24; h++)
      expect(onlinePace(new Date(Date.UTC(2026, 0, 1, h)))).toBeGreaterThan(0);
  });

  it('sells a trip little by little until it leaves', () => {
    const day = 86_400_000;
    expect(soldShare(40 * day)).toBe(0);
    expect(soldShare(10 * day)).toBeLessThan(soldShare(day));
    expect(soldShare(0)).toBe(1);
  });
});
