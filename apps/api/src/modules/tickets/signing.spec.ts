import { describe, expect, it } from 'vitest';
import { isPurchaseLinkToken, purchaseLinkToken } from './purchase-link';
import { newQrNonce, parseQrPayload, qrContent, qrPayload } from './qr';

const SECRET = 'x'.repeat(40);
const TICKET = '0d6f3a9e-8a2b-4c1d-9e7f-1a2b3c4d5e6f';

describe('QR payload', () => {
  it('round trips a signed payload', () => {
    const nonce = newQrNonce();
    const payload = qrPayload(SECRET, TICKET, nonce);
    expect(parseQrPayload(SECRET, payload)).toEqual({ ticketId: TICKET, nonce });
    expect(qrContent('https://b.test', payload)).toBe(`https://b.test/verificar/${payload}`);
  });

  it('rejects tampered or foreign payloads', () => {
    const payload = qrPayload(SECRET, TICKET, 'abc');
    expect(parseQrPayload(SECRET, payload.replace('abc', 'abd'))).toBeNull();
    expect(parseQrPayload('y'.repeat(40), payload)).toBeNull();
    expect(parseQrPayload(SECRET, 'not-a-payload')).toBeNull();
  });

  it('does not accept a purchase link signature as a QR', () => {
    const link = purchaseLinkToken(SECRET, `${TICKET}.abc`);
    expect(parseQrPayload(SECRET, `${TICKET}.abc.${link}`)).toBeNull();
  });
});

describe('purchase link', () => {
  it('only matches its own purchase', () => {
    const token = purchaseLinkToken(SECRET, 'BL-7K3Q9X');
    expect(isPurchaseLinkToken(SECRET, 'BL-7K3Q9X', token)).toBe(true);
    expect(isPurchaseLinkToken(SECRET, 'BL-7K3Q9Y', token)).toBe(false);
  });
});
