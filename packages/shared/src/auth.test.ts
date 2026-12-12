import { describe, expect, it } from 'vitest';
import { isBackofficeRole, loginSchema, registerSchema } from './auth';
import { updateCompanySchema } from './company';
import { createUserSchema } from './users';

describe('auth schemas', () => {
  it('normalizes the email', () => {
    expect(loginSchema.parse({ email: '  Ana@Demo.COM ', password: 'x' }).email).toBe(
      'ana@demo.com',
    );
  });

  it('requires 8 characters in new passwords', () => {
    const res = registerSchema.safeParse({ fullName: 'Ana', email: 'a@b.co', password: 'short' });
    expect(res.success).toBe(false);
  });

  it('knows which roles use the back office', () => {
    expect(isBackofficeRole('SELLER')).toBe(true);
    expect(isBackofficeRole('DRIVER')).toBe(false);
    expect(isBackofficeRole('CUSTOMER')).toBe(false);
  });
});

describe('createUserSchema', () => {
  const base = { fullName: 'Vera', email: 'v@demo.com', password: '12345678' };

  it('asks for a branch when the role is SELLER', () => {
    const res = createUserSchema.safeParse({ ...base, role: 'SELLER' });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.path).toEqual(['branchId']);
  });

  it('accepts other roles without a branch and clears empty optionals', () => {
    const res = createUserSchema.parse({ ...base, role: 'OPERATOR', phone: '' });
    expect(res.phone).toBeNull();
  });
});

describe('updateCompanySchema', () => {
  const company = {
    legalName: 'Ruta SA',
    tradeName: 'Ruta',
    taxId: '30-12345678-9',
    seatHoldMinutes: 10,
    cancelMinHours: 24,
    refundPercent: 80,
  };

  it('accepts a valid company', () => {
    expect(updateCompanySchema.safeParse(company).success).toBe(true);
  });

  it('limits the seat hold to 3-30 minutes', () => {
    expect(updateCompanySchema.safeParse({ ...company, seatHoldMinutes: 45 }).success).toBe(false);
  });

  it('rejects malformed CUITs', () => {
    expect(updateCompanySchema.safeParse({ ...company, taxId: '123' }).success).toBe(false);
  });
});
