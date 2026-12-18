import { randomBytes } from 'node:crypto';
import { sign, verifySignature } from '../../common/signing';
import { type Prisma } from '../../generated/prisma/client';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PART = /^[A-Za-z0-9_-]+$/;

/** Rotated when a ticket is issued again, so an old QR stops working. */
export function newQrNonce(): string {
  return randomBytes(12).toString('base64url');
}

/**
 * QR payload `ticketId.nonce.hmac` (SPEC §6.2): it carries no personal data and cannot be
 * forged without the server's secret.
 */
export function qrPayload(secret: string, ticketId: string, nonce: string): string {
  return `${ticketId}.${nonce}.${sign(secret, 'qr', `${ticketId}.${nonce}`)}`;
}

export function parseQrPayload(
  secret: string,
  payload: string,
): { ticketId: string; nonce: string } | null {
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  const [ticketId, nonce, signature] = parts as [string, string, string];
  if (!UUID.test(ticketId) || !PART.test(nonce) || !PART.test(signature)) return null;
  if (!verifySignature(secret, 'qr', `${ticketId}.${nonce}`, signature)) return null;
  return { ticketId, nonce };
}

/**
 * The QR encodes the public verification page, so a generic camera opens it; the driver's
 * scanner (stage 6) reads the payload from the last path segment.
 */
export function qrContent(webUrl: string, payload: string): string {
  return `${webUrl}/verificar/${payload}`;
}

/**
 * Id of the ticket a QR payload points to, or null when the signature fails or the nonce was
 * rotated (the ticket was issued again and the old QR is void).
 */
export async function ticketIdFromQr(
  db: Pick<Prisma.TransactionClient, 'ticket'>,
  secret: string,
  payload: string,
): Promise<string | null> {
  const parsed = parseQrPayload(secret, payload);
  if (!parsed) return null;
  const ticket = await db.ticket.findUnique({
    where: { id: parsed.ticketId },
    select: { id: true, qrNonce: true },
  });
  return ticket && ticket.qrNonce === parsed.nonce ? ticket.id : null;
}
