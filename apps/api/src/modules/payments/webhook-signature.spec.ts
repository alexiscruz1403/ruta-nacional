import { describe, expect, it } from 'vitest';
import { isValidWebhookSignature, signWebhook } from './webhook-signature';

const SECRET = 'webhook-secret';
const NOW = 1_766_000_000_000;

describe('isValidWebhookSignature', () => {
  const header = signWebhook(SECRET, 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', 'req-1', NOW);

  it('accepts the signature built over the lowercased order id', () => {
    expect(
      isValidWebhookSignature({
        signature: header,
        requestId: 'req-1',
        dataId: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3',
        secret: SECRET,
        now: NOW,
      }),
    ).toBe(true);
  });

  it('rejects another secret, request or order', () => {
    const base = {
      signature: header,
      requestId: 'req-1',
      dataId: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3',
      now: NOW,
    };
    expect(isValidWebhookSignature({ ...base, secret: 'other' })).toBe(false);
    expect(isValidWebhookSignature({ ...base, secret: SECRET, requestId: 'req-2' })).toBe(false);
    expect(isValidWebhookSignature({ ...base, secret: SECRET, dataId: 'ORD02' })).toBe(false);
  });

  it('rejects old notifications and malformed headers', () => {
    const base = { requestId: 'req-1', dataId: 'ORD01JQ4S4KY8HWQ6NA5PXB65B3D3', secret: SECRET };
    expect(isValidWebhookSignature({ ...base, signature: header, now: NOW + 11 * 60_000 })).toBe(
      false,
    );
    expect(isValidWebhookSignature({ ...base, signature: 'v1=abc', now: NOW })).toBe(false);
    expect(isValidWebhookSignature({ ...base, signature: undefined, now: NOW })).toBe(false);
  });
});
