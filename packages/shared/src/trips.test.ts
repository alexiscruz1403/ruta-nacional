import { describe, expect, it } from 'vitest';
import { assignTripSchema, rangesOverlap } from './trips';

describe('rangesOverlap', () => {
  it('treats ranges as half open, like tstzrange', () => {
    expect(rangesOverlap(0, 10, 5, 15)).toBe(true);
    expect(rangesOverlap(0, 10, 10, 20)).toBe(false);
    expect(rangesOverlap(5, 6, 0, 10)).toBe(true);
  });
});

describe('assignTripSchema', () => {
  it('turns empty selects into null', () => {
    expect(assignTripSchema.parse({ vehicleId: '', driverId: '' })).toEqual({
      vehicleId: null,
      driverId: null,
    });
  });
});
