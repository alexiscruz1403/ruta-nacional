import { type AuthUser, isBackofficeRole } from '@boleteria/shared';

/** Only same site paths: `//evil.com` or full URLs are ignored (open redirect). */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export function homeFor(user: AuthUser): string {
  return isBackofficeRole(user.role) ? '/admin' : '/';
}
