import { type AuthUser, isBackofficeRole } from '@boleteria/shared';

/** Only same site paths: `//evil.com` or full URLs are ignored (open redirect). */
export function safeNext(next: string | null): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}

export function homeFor(user: Pick<AuthUser, 'role'>): string {
  if (user.role === 'DRIVER') return '/driver';
  return isBackofficeRole(user.role) ? '/admin' : '/';
}
