// Routing for platform.vireek.com (developer docs). Pure: used by the Worker and by the SPA.
import { APP_HOST, APP_ROUTE_PREFIXES, PUBLIC_HOST, WWW_HOST, isAppHostPath, type OptionalHostId } from './hosts.ts';

export const PLATFORM_HOST = `platform.${PUBLIC_HOST}`;

// /sandbox is deliberately absent: it needs the signed-in session, which does not exist on a new origin.
export const PLATFORM_PAGES: readonly string[] = [
  '/', '/docs', '/sdks', '/developers/quickstarts', '/developers/api-basics', '/developers/api-reference',
  '/developers/webhooks', '/developers/cli', '/developers/changelog',
];

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
const isDocsPath = (p: string) => under(p, '/docs') || under(p, '/sdks') || under(p, '/developers');
const trim = (p: string) => p.replace(/\/+$/, '') || '/';

/** Where this page address should live instead, or null if it is already in the right place. */
export function platformTarget(url: URL, enabled: ReadonlySet<OptionalHostId>): string | null {
  if (!enabled.has('platform')) return null;
  const path = trim(url.pathname);
  const tail = `${url.search}${url.hash}`;
  if (url.hostname === PLATFORM_HOST) {
    if (path === '/developers') return `https://${PLATFORM_HOST}/${tail}`;
    // Integrations depend on these answering in place, so they are never redirected.
    if (under(path, '/.well-known') || under(path, '/embed')) return null;
    if (path === '/' || isDocsPath(path)) return null;
    const toApp = enabled.has('app') && APP_ROUTE_PREFIXES.some((p) => under(path, p));
    return `https://${toApp ? APP_HOST : PUBLIC_HOST}${path}${tail}`;
  }
  if ((url.hostname !== PUBLIC_HOST && url.hostname !== WWW_HOST) || !isDocsPath(path)) return null;
  return `https://${PLATFORM_HOST}${path === '/developers' ? '/' : path}${tail}`;
}

/** Canonical URL of a page after the move. Unchanged while the host is off. */
export function platformCanonical(canonical: string, enabled: ReadonlySet<OptionalHostId>): string {
  try {
    return platformTarget(new URL(canonical), enabled) ?? canonical;
  } catch {
    return canonical;
  }
}

/** Files (not pages) the platform host serves itself. */
export function isPlatformAsset(path: string): boolean {
  return !APP_ROUTE_PREFIXES.some((p) => under(path, p)) && isAppHostPath(path);
}
