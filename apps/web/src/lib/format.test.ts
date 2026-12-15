import { describe, expect, it } from 'vitest';
import { formatArrival, formatDayMonth, formatDayShort, formatTime } from './format';

describe('trip formats', () => {
  it('shows times in Argentina', () => {
    expect(formatTime('2026-12-24T09:00:00Z')).toBe('06:00');
  });

  it('marks arrivals on the next day', () => {
    expect(formatArrival('2026-12-24T23:00:00Z', '2026-12-25T10:15:00Z')).toBe('07:15⁺¹');
    expect(formatArrival('2026-12-24T09:00:00Z', '2026-12-24T13:00:00Z')).toBe('10:00');
  });

  it('names days like the lists of the design', () => {
    expect(formatDayShort('2026-12-12')).toBe('Sáb 12 dic');
    expect(formatDayMonth('2026-12-08')).toBe('08/12');
  });
});
