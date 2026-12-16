import { type CookieOptions, type Request, type Response } from 'express';
import { API_PREFIX } from '../../setup-app';

/**
 * The purchase token travels in an httpOnly cookie scoped to the purchase's path, so a visitor
 * can have several purchases open and each cookie only reaches its own (SPEC §5.4).
 */
export const PURCHASE_COOKIE = 'bl_purchase';

/** Long enough to come back from Mercado Pago after the hold (stage 5). */
const COOKIE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const pathOf = (code: string) => `/${API_PREFIX}/purchases/${code}`;

export function setPurchaseCookie(res: Response, code: string, token: string, secure: boolean) {
  const options: CookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: pathOf(code),
    maxAge: COOKIE_TTL_MS,
  };
  res.cookie(PURCHASE_COOKIE, token, options);
}

export function clearPurchaseCookie(res: Response, code: string): void {
  res.clearCookie(PURCHASE_COOKIE, { path: pathOf(code) });
}

export function readPurchaseToken(req: Request): string | undefined {
  const value: unknown = req.cookies?.[PURCHASE_COOKIE];
  return typeof value === 'string' && value ? value : undefined;
}
