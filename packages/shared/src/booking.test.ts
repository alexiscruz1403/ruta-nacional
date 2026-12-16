import { describe, expect, it } from 'vitest';
import { createHoldSchema, passengerSchema, passengersFormSchema } from './booking';

const A = '0d6f3a9e-8a2b-4c1d-9e7f-1a2b3c4d5e6f';
const passenger = {
  ticketCode: 'TK-AAAAAA',
  firstName: 'Lucía',
  lastName: 'Fernández',
  docType: 'DNI' as const,
  docNumber: '38442117',
};

describe('createHoldSchema', () => {
  it('rejects repeated seats', () => {
    const r = createHoldSchema.safeParse({ fromStopId: A, toStopId: A, seats: [3, 3] });
    expect(r.success).toBe(false);
  });
});

describe('passengerSchema', () => {
  it('asks for a DNI with 7 or 8 digits', () => {
    expect(passengerSchema.safeParse(passenger).success).toBe(true);
    expect(passengerSchema.safeParse({ ...passenger, docNumber: '38.442.117' }).success).toBe(
      false,
    );
  });

  it('accepts letters in a passport', () => {
    const r = passengerSchema.parse({ ...passenger, docType: 'PASAPORTE', docNumber: 'aab123456' });
    expect(r.docNumber).toBe('AAB123456');
  });
});

describe('passengersFormSchema', () => {
  it('needs a valid email without a session', () => {
    const missing = passengersFormSchema(false).safeParse({ passengers: [passenger] });
    expect(missing.error?.issues[0]?.path).toEqual(['buyerEmail']);
    const invalid = passengersFormSchema(false).safeParse({
      buyerEmail: 'lucia@',
      passengers: [passenger],
    });
    expect(invalid.error?.issues[0]?.message).toBe('Ingresá un email válido.');
    const ok = passengersFormSchema(false).safeParse({
      buyerEmail: 'Lucia@mail.com',
      passengers: [passenger],
    });
    expect(ok.success).toBe(true);
  });

  it('does not ask for the email with a session', () => {
    expect(passengersFormSchema(true).safeParse({ passengers: [passenger] }).success).toBe(true);
  });
});
