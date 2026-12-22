import { describe, expect, it } from 'vitest';
import { isSaved } from './query-cache';

describe('isSaved', () => {
  it('keeps only the trips of a driver', () => {
    expect(isSaved('DRIVER', ['trip-passengers', 'x'])).toBe(true);
    expect(isSaved('DRIVER', ['purchases', 'mine', 1])).toBe(false);
  });

  it('keeps the purchases of a customer', () => {
    expect(isSaved('CUSTOMER', ['purchases', 'mine', 1])).toBe(true);
    expect(isSaved('CUSTOMER', ['purchase', 'ABC'])).toBe(true);
    expect(isSaved('CUSTOMER', ['trip-seats', 'x'])).toBe(false);
  });

  it('keeps what the staff sees, except what is only useful fresh', () => {
    expect(isSaved('ADMIN', ['trips', { page: 1 }])).toBe(true);
    expect(isSaved('SELLER', ['purchases', 'list', {}])).toBe(true);
    expect(isSaved('SELLER', ['trip-seats', 'x', 1, 2])).toBe(false);
    expect(isSaved('OPERATOR', ['trips', 'x', 'assignment-options'])).toBe(false);
    expect(isSaved('OPERATOR', ['schedules', 'generate-preview', {}])).toBe(false);
  });
});
