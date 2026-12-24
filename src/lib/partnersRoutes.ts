// src/lib/partnersRoutes.ts
// Routing rules for partners.vireek.com. Pure: shared by the Worker, the SPA and the tests.
import { APP_HOST, PUBLIC_HOST, WWW_HOST, type OptionalHostId } from './hosts.ts';

export const PARTNERS_HOST = `partners.${PUBLIC_HOST}`;
export const PARTNERS_ORIGIN = `https://${PARTNERS_HOST}`;

/** Public pages: clean path on the partners host -> the existing route (and prerendered file) on vireek.com. */
export const PARTNERS_PAGES: Readonly<Record<string, string>> = { '/': '/partners', '/affiliate': '/affiliate' };

export const PARTNERS_HOME_PATH = '/partner-portal';

// Signing in has to work on this origin, because a session is not shared between origins.
// /signup is deliberately absent: referral attribution is stored on vireek.com, so accounts are created there.
const AUTH_PATHS: readonly string[] = [
  '/login', '/forgot-password', '/reset-password', '/verify-email', '/mfa', '/sso-login',
  '/index.html', '/offline', '/offline.html', '/maintenance', '/error',
  '/legal/accept', '/legal/msa-acceptance',
];

const trim = (p: string): string => p.replace(/\/+$/, '') || '/';
const under = (p: string, prefix: string): boolean => p === prefix || p.startsWith(`${prefix}/`);
const own = (key: string): string | null =>
  Object.prototype.hasOwnProperty.call(PARTNERS_PAGES, key) ? PARTNERS_PAGES[key] : null;

/** Path on the partners host for a path that moved there, or null. Exact public pages plus the portal. */
export function movedPath(pathname: string): string | null {
  const path = trim(pathname);
  if (path === '/partners') return '/';
  if (path === '/affiliate' || under(path, PARTNERS_HOME_PATH)) return path;
  return null;
}

const partnersUrl = (path: string, suffix: string): string => `${PARTNERS_ORIGIN}${path === '/' && !suffix ? '' : path}${suffix}`;

export type PartnersDecision =
  | { action: 'pass' }
  | { action: 'redirect'; location: string }
  | { action: 'page'; assetPath: string }
  | { action: 'app' }
  | { action: 'file' }
  | { action: 'robots' }
  | { action: 'sitemap' }
  | { action: 'not-found' };

/** `isFile` marks build assets and root static files. */
export function decidePartners(
  url: URL,
  method: string,
  enabled: ReadonlySet<OptionalHostId>,
  isFile: (path: string) => boolean,
): PartnersDecision {
  if (!enabled.has('partners')) return { action: 'pass' };
  const host = url.hostname.toLowerCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const { pathname, search } = url;

  if (host !== PARTNERS_HOST) {
    // Writes are never redirected.
    if (!isRead || (host !== PUBLIC_HOST && host !== WWW_HOST && host !== APP_HOST)) return { action: 'pass' };
    const moved = movedPath(pathname);
    return moved ? { action: 'redirect', location: partnersUrl(moved, search) } : { action: 'pass' };
  }

  if (!isRead) return { action: 'not-found' };
  // .well-known files are never redirected. Only security.txt is answered here.
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt' ? { action: 'file' } : { action: 'not-found' };
  }
  if (pathname === '/robots.txt') return { action: 'robots' };
  if (pathname === '/sitemap.xml') return { action: 'sitemap' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  const bare = trim(pathname);
  if (bare === '/partners') return { action: 'redirect', location: `${url.origin}/${search}` };
  if (bare !== pathname) return { action: 'redirect', location: `${url.origin}${bare}${search}` };
  const assetPath = own(bare);
  if (assetPath) return { action: 'page', assetPath };
  if (under(bare, PARTNERS_HOME_PATH) || AUTH_PATHS.includes(bare)) return { action: 'app' };
  if (isFile(pathname)) return { action: 'file' };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}

// The lookahead keeps /partners/directory, image files and look-alike slugs untouched.
const MOVED_URL_RE = /https:\/\/vireek\.com(\/partners|\/affiliate|\/partner-portal(?:\/[a-z-]+)?)(?![\w/-]|\.\w)/g;

/** Rewrites moved vireek.com URLs (canonical, og:url, JSON-LD) to their partners-host URL. */
export const rewritePartnersUrls = (text: string): string =>
  text.replace(MOVED_URL_RE, (all, path: string) => {
    const moved = movedPath(path);
    return moved ? partnersUrl(moved, '') : all;
  });

export const partnersCanonical = (url: string, enabled: ReadonlySet<OptionalHostId>): string =>
  enabled.has('partners') ? rewritePartnersUrls(url) : url;

/** Drops moved URLs from the apex sitemap, so it never lists a redirect. */
export const stripPartnersFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) => {
    const loc = /<loc>\s*https:\/\/vireek\.com([^<\s]*)\s*<\/loc>/.exec(block);
    return loc && movedPath(loc[1]) ? '' : block;
  });

export const partnersRobots = (): string => `User-agent: *\nAllow: /\nSitemap: ${PARTNERS_ORIGIN}/sitemap.xml\n`;

export const partnersSitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.keys(PARTNERS_PAGES)
    .map((p) => `  <url><loc>${partnersUrl(p, '')}</loc></url>`)
    .join('\n')}\n</urlset>\n`;

export type ClientTarget =
  | { kind: 'stay' }
  | { kind: 'leave'; to: string }
  | { kind: 'navigate'; to: string }
  | { kind: 'home-page' };

/** The same rules for in-app navigation, which never reaches the Worker. */
export function partnersClientTarget(
  hostname: string,
  pathname: string,
  suffix: string,
  enabled: ReadonlySet<OptionalHostId>,
): ClientTarget {
  if (!enabled.has('partners')) return { kind: 'stay' };
  const host = hostname.toLowerCase();
  const path = trim(pathname);
  if (host !== PARTNERS_HOST) {
    if (host !== PUBLIC_HOST && host !== WWW_HOST && host !== APP_HOST) return { kind: 'stay' };
    const moved = movedPath(path);
    return moved ? { kind: 'leave', to: partnersUrl(moved, suffix) } : { kind: 'stay' };
  }
  if (path === '/') return { kind: 'home-page' };
  if (path === '/partners') return { kind: 'navigate', to: `/${suffix}` };
  // Post-sign-in code paths navigate to /dashboard; on this host that means the portal.
  if (path === '/dashboard') return { kind: 'navigate', to: `${PARTNERS_HOME_PATH}${suffix}` };
  if (path === '/affiliate' || under(path, PARTNERS_HOME_PATH) || AUTH_PATHS.includes(path)) return { kind: 'stay' };
  return { kind: 'leave', to: `https://${PUBLIC_HOST}${pathname}${suffix}` };
}
