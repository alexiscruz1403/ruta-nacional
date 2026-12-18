import { type NextRequest, NextResponse } from 'next/server';

/**
 * Only redirects: the session cookie is not sensitive (it holds the role) and the API checks
 * every request. Signed out visitors of /admin and /driver go to the login with a way back.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has('bl_session')) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/admin/:path*', '/driver/:path*'],
};
