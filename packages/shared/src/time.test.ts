import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateInBuenosAires,
  minutesToTime,
  timeInBuenosAires,
  weekdayOf,
  zonedToUtc,
} from './time';

describe('time helpers', () => {
  it('converts Argentine wall clock times to UTC and back', () => {
    const at = zonedToUtc('2026-12-31', '22:15');
    expect(at.toISOString()).toBe('2027-01-01T01:15:00.000Z');
    expect(dateInBuenosAires(at)).toBe('2026-12-31');
    expect(timeInBuenosAires(at)).toBe('22:15');
  });

  it('moves across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('numbers weekdays from Monday', () => {
    expect(weekdayOf('2026-12-14')).toBe(0);
    expect(weekdayOf('2026-12-20')).toBe(6);
  });

  it('wraps minutes past midnight', () => {
    expect(minutesToTime(1500)).toBe('01:00');
  });
});
