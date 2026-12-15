import { describe, expect, it } from 'vitest';
import { ARGENTINE_PROVINCES, provinceSchema } from './provinces';

describe('provinces', () => {
  it('lists the 23 provinces and the Autonomous City, without repeats', () => {
    expect(ARGENTINE_PROVINCES).toHaveLength(24);
    expect(new Set(ARGENTINE_PROVINCES).size).toBe(24);
    expect(ARGENTINE_PROVINCES).toContain('Ciudad Autónoma de Buenos Aires');
  });

  it('accepts only names from the list', () => {
    expect(provinceSchema.parse('Córdoba')).toBe('Córdoba');
    expect(provinceSchema.safeParse('Cordoba').error?.issues[0]?.message).toBe(
      'Elegí una provincia.',
    );
    expect(provinceSchema.safeParse('').success).toBe(false);
  });
});
