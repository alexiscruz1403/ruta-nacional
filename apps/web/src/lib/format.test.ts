import { describe, expect, it } from 'vitest';
import {
  describeDeparture,
  formatArrival,
  formatCountdown,
  formatDayLong,
  formatDayMonth,
  formatDayShort,
  formatTime,
} from './format';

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

  it('writes long days and departures in words', () => {
    expect(formatDayLong('2026-12-12')).toBe('sábado 12 de diciembre');
    // 02:30 UTC of the 13th is still the 12th in Argentina.
    expect(describeDeparture('L1', '2026-12-13T02:30:00Z')).toBe('L1 del sáb 12 dic a las 23:30');
  });

  it('counts down minutes and seconds', () => {
    expect(formatCountdown(605)).toBe('10:05');
    expect(formatCountdown(59.6)).toBe('0:59');
    expect(formatCountdown(-3)).toBe('0:00');
  });
});
