import { createHmac } from 'node:crypto';
import { safeEqual } from '../../common/signing';

/** Notifications older than this are refused (replays). */
const TOLERANCE_MS = 10 * 60 * 1000;

export interface WebhookSignatureInput {
  /** `x-signature` header: `ts=<ms>,v1=<hex>`. */
  signature: string | undefined;
  /** `x-request-id` header. */
  requestId: string | undefined;
  /** `data.id` query parameter (the order id). */
  dataId: string | undefined;
  secret: string;
  now?: number;
}

/**
 * Mercado Pago's webhook signature (SPEC RNF04): HMAC-SHA256 with the dashboard's secret over
 * `id:<data.id lowercased>;request-id:<x-request-id>;ts:<ts>;`, leaving out the missing parts.
 */
export function isValidWebhookSignature(input: WebhookSignatureInput): boolean {
  if (!input.signature) return false;
  const fields = new Map(
    input.signature.split(',').map((part) => {
      const [key, ...rest] = part.trim().split('=');
      return [key ?? '', rest.join('=')] as const;
    }),
  );
  const ts = fields.get('ts');
  const v1 = fields.get('v1');
  if (!ts || !v1 || !/^\d+$/.test(ts)) return false;

  // Documented in milliseconds; older integrations sent seconds.
  const tsMs = ts.length <= 10 ? Number(ts) * 1000 : Number(ts);
  if (Math.abs((input.now ?? Date.now()) - tsMs) > TOLERANCE_MS) return false;

  let manifest = '';
  if (input.dataId) manifest += `id:${input.dataId.toLowerCase()};`;
  if (input.requestId) manifest += `request-id:${input.requestId};`;
  manifest += `ts:${ts};`;
  const expected = createHmac('sha256', input.secret).update(manifest).digest('hex');
  return safeEqual(expected, v1.toLowerCase());
}

/** Builds a valid header (tests and the local simulator). */
export function signWebhook(secret: string, dataId: string, requestId: string, ts: number): string {
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  return `ts=${ts},v1=${createHmac('sha256', secret).update(manifest).digest('hex')}`;
}
