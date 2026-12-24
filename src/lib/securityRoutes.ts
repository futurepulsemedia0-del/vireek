// security.vireek.com is only an alias of trust.vireek.com/security: it has no pages of its own.
// Dependency-free apart from the trust URL map: runs in the Worker and under Vitest.
import { TRUST_PATH_MAP, internalPathFor, stripSlash, trustUrl } from './trustRoutes.ts';

export const SECURITY_HOSTNAME = 'security.vireek.com';

/** The security page on the trust host, taken from the trust URL map so the two cannot drift. */
const TARGET = TRUST_PATH_MAP['/security'];

export type SecurityDecision =
  | { action: 'redirect'; location: string; canBePermanent: true }
  | { action: 'not-found' };

/**
 * Trust-host path for a path on the alias, or null when there is no such page.
 * "/" and "/security" are the security page; "/whitepaper" and "/security/whitepaper" the white paper.
 */
export function securityTarget(pathname: string): string | null {
  const bare = stripSlash(pathname);
  if (bare === '/') return TARGET;
  const full = bare === TARGET || bare.startsWith(`${TARGET}/`) ? bare : `${TARGET}${bare}`;
  return internalPathFor(full) ? full : null;
}

/**
 * The destination origin is fixed and the path comes from the trust URL map, so no request can steer the
 * redirect elsewhere. The query is kept. Writes are refused: a redirected POST would turn into a GET.
 * security.txt stays on vireek.com, so /.well-known/ is never redirected.
 */
export function decideSecurityHost(url: URL, isRead: boolean): SecurityDecision {
  const target = isRead && !url.pathname.startsWith('/.well-known/') ? securityTarget(url.pathname) : null;
  return target
    ? { action: 'redirect', location: trustUrl(target, url.search), canBePermanent: true }
    : { action: 'not-found' };
}
