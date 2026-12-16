import { describe, expect, it } from 'vitest';
import { parseMoney, percentOf, sumMoney } from './money';
import {
  boxOfficePaymentSchema,
  cancellationQuote,
  changeDue,
  paymentStateOf,
  purchaseStatusAfterRefunds,
  refundSchema,
} from './payments';

const policy = { cancelMinHours: 24, refundPercent: '80.00' };
const boardingAt = new Date('2026-12-24T12:00:00Z');

describe('money', () => {
  it('rounds percents to the cent', () => {
    expect(percentOf('33333.33', 80)).toBe('26666.66');
    expect(percentOf('10.05', 50)).toBe('5.03');
  });

  it('adds amounts without float errors', () => {
    expect(sumMoney(['0.10', '0.20'])).toBe('0.30');
  });

  it('parses typed amounts with comma or dot', () => {
    expect(parseMoney('1500,5')).toBe('1500.50');
    expect(parseMoney('abc')).toBeNull();
  });
});

describe('cancellationQuote', () => {
  it('gives the policy percent before the deadline', () => {
    const q = cancellationQuote({
      boardingAt,
      now: new Date('2026-12-23T11:59:00Z'),
      policy,
      prices: ['10000.00', '5000.00'],
    });
    expect(q).toMatchObject({
      withinPolicy: true,
      departed: false,
      percent: 80,
      total: '12000.00',
    });
    expect(q.refunds).toEqual(['8000.00', '4000.00']);
    expect(q.deadline).toBe('2026-12-23T12:00:00.000Z');
  });

  it('gives nothing after the deadline', () => {
    const q = cancellationQuote({
      boardingAt,
      now: new Date('2026-12-23T12:00:01Z'),
      policy,
      prices: ['10000.00'],
    });
    expect(q).toMatchObject({ withinPolicy: false, departed: false, percent: 0, total: '0.00' });
  });

  it('knows when the bus already left', () => {
    const q = cancellationQuote({ boardingAt, now: boardingAt, policy, prices: ['1.00'] });
    expect(q.departed).toBe(true);
  });
});

describe('purchaseStatusAfterRefunds', () => {
  it('is partially refunded while tickets remain', () => {
    expect(
      purchaseStatusAfterRefunds({ activeTickets: 1, paid: '200.00', refunded: '80.00' }),
    ).toBe('PARTIALLY_REFUNDED');
  });

  it('is refunded when every ticket was cancelled with money back', () => {
    expect(
      purchaseStatusAfterRefunds({ activeTickets: 0, paid: '200.00', refunded: '160.00' }),
    ).toBe('REFUNDED');
  });

  it('is refunded when everything was given back, even with tickets left', () => {
    expect(
      purchaseStatusAfterRefunds({ activeTickets: 2, paid: '200.00', refunded: '200.00' }),
    ).toBe('REFUNDED');
  });

  it('is cancelled when nothing was given back', () => {
    expect(purchaseStatusAfterRefunds({ activeTickets: 0, paid: '200.00', refunded: '0.00' })).toBe(
      'CANCELLED',
    );
  });
});

describe('box office', () => {
  it('computes the change, or null when the cash is short', () => {
    expect(changeDue('15400.00', '20000')).toBe('4600.00');
    expect(changeDue('15400.00', '15000')).toBeNull();
  });

  it('validates cash and card payments', () => {
    expect(boxOfficePaymentSchema.parse({ method: 'CASH', amountReceived: '20000,5' })).toEqual({
      method: 'CASH',
      amountReceived: '20000.50',
    });
    expect(boxOfficePaymentSchema.safeParse({ method: 'CASH', amountReceived: '' }).success).toBe(
      false,
    );
    expect(
      boxOfficePaymentSchema.safeParse({ method: 'CARD', operationNumber: '12' }).success,
    ).toBe(false);
  });

  it('refunds need a positive amount and a reason', () => {
    expect(refundSchema.safeParse({ amount: '0', reason: 'x' }).success).toBe(false);
    expect(refundSchema.safeParse({ amount: '10', reason: '' }).success).toBe(false);
  });
});

describe('paymentStateOf', () => {
  it('simplifies the payment status', () => {
    expect(paymentStateOf('REFUNDED')).toBe('ACCEPTED');
    expect(paymentStateOf('PENDING')).toBe('PENDING');
    expect(paymentStateOf('CANCELLED')).toBe('REJECTED');
  });
});
