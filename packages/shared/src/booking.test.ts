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
  it('needs both emails to match without a session', () => {
    const r = passengersFormSchema(false).safeParse({
      buyerEmail: 'lucia@mail.com',
      buyerEmailConfirm: 'lucia@mail.co',
      passengers: [passenger],
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Los emails no coinciden.');
  });

  it('ignores case when comparing', () => {
    const r = passengersFormSchema(false).safeParse({
      buyerEmail: 'Lucia@mail.com',
      buyerEmailConfirm: 'lucia@MAIL.com',
      passengers: [passenger],
    });
    expect(r.success).toBe(true);
  });

  it('does not ask for the email with a session', () => {
    expect(passengersFormSchema(true).safeParse({ passengers: [passenger] }).success).toBe(true);
  });
});
