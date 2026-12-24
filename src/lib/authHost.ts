// src/lib/authHost.ts
// auth.vireek.com is an alias for the sign-in screens on the app host. It serves no page, sets no cookie and
// keeps no session. Pure and dependency-free; registered in ./hosts.ts.

export const AUTH_HOSTNAME = 'auth.vireek.com';

/** Root and every unknown path land here. */
export const AUTH_DEFAULT_PATH = '/login';

/** Routes declared in src/App.tsx that keep their own path. Each must also be in APP_ROUTE_PREFIXES. */
export const AUTH_ALIAS_PATHS: readonly string[] = [
  AUTH_DEFAULT_PATH,
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/mfa',
  '/sso-login',
  '/oauth/authorize',
];

export type AuthHostDecision =
  | { action: 'redirect'; location: string; canBePermanent: true }
  | { action: 'serve'; noindex: true }
  | { action: 'not-found' };

/**
 * `targetOrigin` is null while the destination host is off. `localFiles` are answered by auth.vireek.com itself.
 * The Location is built only from constants plus the query string, so a request can never choose the destination.
 */
export function decideAuthHost(
  url: URL,
  isRead: boolean,
  targetOrigin: string | null,
  localFiles: readonly string[],
): AuthHostDecision {
  const { pathname, search } = url;
  // A redirected POST would silently become a GET (or resend credentials with 307), so writes are refused.
  if (!isRead) return { action: 'not-found' };
  if (localFiles.includes(pathname)) return { action: 'serve', noindex: true };
  // .well-known files are trust statements about one origin and are never redirected.
  if (pathname.startsWith('/.well-known/') || !targetOrigin) return { action: 'not-found' };

  const bare = pathname.replace(/\/+$/, '');
  const path = AUTH_ALIAS_PATHS.find((p) => p === bare) ?? AUTH_DEFAULT_PATH;
  return { action: 'redirect', location: `${targetOrigin}${path}${search}`, canBePermanent: true };
}
