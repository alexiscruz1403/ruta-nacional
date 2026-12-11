import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

const base = { DATABASE_URL: 'postgresql://u:p@localhost:5433/boleteria_dev' };

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(4001);
    expect(env.R2_PREFIX).toBe('boleteria/');
    expect(env.SWAGGER_ENABLED).toBe(true);
  });

  it('treats empty optional values as unset', () => {
    expect(validateEnv({ ...base, R2_BUCKET: '' }).R2_BUCKET).toBeUndefined();
  });

  it('accepts nested prefixes and rejects malformed ones', () => {
    expect(validateEnv({ ...base, R2_PREFIX: 'dev/boleteria/' }).R2_PREFIX).toBe('dev/boleteria/');
    expect(() => validateEnv({ ...base, R2_PREFIX: 'boleteria' })).toThrow(/R2_PREFIX/);
    expect(() => validateEnv({ ...base, R2_PREFIX: '../x/' })).toThrow(/R2_PREFIX/);
  });

  it('lists every invalid variable', () => {
    expect(() => validateEnv({ PORT: 'abc' })).toThrow(
      /DATABASE_URL[\s\S]*PORT|PORT[\s\S]*DATABASE_URL/,
    );
  });
});
