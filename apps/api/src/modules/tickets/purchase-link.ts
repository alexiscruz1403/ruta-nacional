import { sign, verifySignature } from '../../common/signing';

/**
 * Signed links of the emails (SPEC RF20): `?t=` opens the purchase without an account. The
 * signature is stateless, so it keeps working after the checkout cookie is gone.
 */
export function purchaseLinkToken(secret: string, code: string): string {
  return sign(secret, 'link', code);
}

export function isPurchaseLinkToken(secret: string, code: string, token: string): boolean {
  return verifySignature(secret, 'link', code, token);
}
