import { describe, expect, it } from 'vitest';
import { assertSellerBranch } from '../users/users.service';
import { generateToken, hashToken } from './tokens';

describe('tokens', () => {
  it('generates long, url safe, unique tokens', () => {
    const a = generateToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(generateToken()).not.toBe(a);
  });

  it('hashes deterministically to 64 hex characters', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'));
    expect(hashToken('abc')).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('assertSellerBranch', () => {
  it('requires a branch only for sellers', () => {
    expect(() => assertSellerBranch('SELLER', null)).toThrow(/sucursal/);
    expect(() => assertSellerBranch('SELLER', 'b1')).not.toThrow();
    expect(() => assertSellerBranch('OPERATOR', null)).not.toThrow();
  });
});
