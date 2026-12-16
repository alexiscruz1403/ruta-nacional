import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * HMAC-SHA256 of a value, base64url and truncated to 128 bits. The domain keeps a signature
 * made for one use (a QR) from being valid for another (a purchase link).
 */
export function sign(secret: string, domain: 'qr' | 'link', value: string): string {
  return createHmac('sha256', secret)
    .update(`${domain}:${value}`)
    .digest()
    .subarray(0, 16)
    .toString('base64url');
}

export function verifySignature(
  secret: string,
  domain: 'qr' | 'link',
  value: string,
  signature: string,
): boolean {
  return safeEqual(sign(secret, domain, value), signature);
}

/** Constant time comparison of two strings (false when the lengths differ). */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
