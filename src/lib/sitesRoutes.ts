// src/lib/sitesRoutes.ts
// Rules for the separate domain that serves pages written by customers (/lp/:slug and /book/:slug).
// Pure and dependency-free: used by the SPA, by worker/sites.ts and by the tests.

/**
 * The name reserved for this purpose. It is NOT a default: ownership is unconfirmed, so nothing is redirected
 * until SITES_HOST / VITE_SITES_HOST name a domain explicitly.
 */
export const SITES_PLANNED_HOSTNAME = 'vireek.app';

/** Product addresses whose /lp and /book links move. Preview deployments and localhost are never listed. */
const PRODUCT_HOSTS: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com'];

const DOMAIN_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
/** Sharing vireek.com would share its cookie scope; the others are not ours to serve a public site from. */
const FORBIDDEN_SUFFIXES: readonly string[] = ['vireek.com', 'vercel.app', 'workers.dev', 'supabase.co', 'localhost'];
const SLUG_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const ASSET_DIRS: readonly string[] = ['/assets/', '/fonts/', '/icons/', '/brand/', '/images/', '/audio/', '/copy/'];
// No sw.js and no web manifest on purpose: this domain is not an installable app and sends no push.
const ASSET_FILES: readonly string[] = [
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-96x96.png',
  '/apple-touch-icon.png',
  '/.well-known/security.txt',
];

export interface SitesConfig {
  readonly host: string;
  /** Booking links move only when this is on as well. The domain serves /book either way. */
  readonly moveBooking: boolean;
}

export type SitesPageKind = 'lp' | 'book';

export interface SitesPage {
  readonly kind: SitesPageKind;
  readonly slug: string;
  /** Canonical path, without a trailing slash. */
  readonly path: string;
}

export function parseSitesHost(raw: string | null | undefined): string | null {
  const host = (raw ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!DOMAIN_RE.test(host)) return null;
  return FORBIDDEN_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`)) ? null : host;
}

/** null = the feature is off. It needs the switch AND a valid host name. */
export function sitesConfig(
  switchedOn: boolean,
  rawHost: string | null | undefined,
  rawMoveBooking: string | null | undefined,
): SitesConfig | null {
  const host = parseSitesHost(rawHost);
  if (!switchedOn || !host) return null;
  return { host, moveBooking: (rawMoveBooking ?? '').trim() === '1' };
}

export function matchSitesPage(pathname: string): SitesPage | null {
  const match = /^\/(lp|book)\/([^/]+)\/*$/.exec(pathname);
  if (!match || !SLUG_RE.test(match[2])) return null;
  const kind = match[1] as SitesPageKind;
  return { kind, slug: match[2], path: `/${kind}/${match[2]}` };
}

const moves = (kind: SitesPageKind, config: SitesConfig) => kind === 'lp' || config.moveBooking;

/** New address of a customer page requested on a product host, or null. The destination origin is constant. */
export function movedPageUrl(
  hostname: string,
  pathname: string,
  search: string,
  config: SitesConfig | null,
): string | null {
  if (!config || !PRODUCT_HOSTS.includes(hostname.toLowerCase())) return null;
  const page = matchSitesPage(pathname);
  return page && moves(page.kind, config) ? `https://${config.host}${page.path}${search}` : null;
}

/** Origin to print, copy or encode for a customer page. Unchanged while off, on previews and on localhost. */
export function publicPageOrigin(
  kind: SitesPageKind,
  hostname: string,
  currentOrigin: string,
  config: SitesConfig | null,
): string {
  return config && PRODUCT_HOSTS.includes(hostname.toLowerCase()) && moves(kind, config)
    ? `https://${config.host}`
    : currentOrigin;
}

export type SitesDecision =
  | { action: 'pass' }
  | { action: 'redirect'; location: string; permanentAllowed: boolean }
  | { action: 'page'; page: SitesPage }
  | { action: 'asset' }
  | { action: 'home' }
  | { action: 'robots' }
  | { action: 'sitemap' }
  | { action: 'not-found' };

/**
 * @param heldHosts names that must never fall through to the product while the feature is off, so that adding
 *                  the DNS route before the switch cannot put the signed-in app on the customer domain.
 */
export function decideSites(
  url: URL,
  method: string,
  config: SitesConfig | null,
  heldHosts: readonly string[],
): SitesDecision {
  const hostname = url.hostname.toLowerCase();
  const bare = hostname.replace(/^www\./, '');
  const isRead = method === 'GET' || method === 'HEAD';
  const { pathname, search } = url;

  if (!config || bare !== config.host) {
    if (heldHosts.includes(bare)) return { action: 'not-found' };
    // Writes are never redirected: a redirected POST would silently become a GET.
    const moved = isRead ? movedPageUrl(hostname, pathname, search, config) : null;
    return moved ? { action: 'redirect', location: moved, permanentAllowed: true } : { action: 'pass' };
  }

  if (!isRead) return { action: 'not-found' };
  if (hostname !== config.host) {
    return { action: 'redirect', location: `https://${config.host}${pathname}${search}`, permanentAllowed: false };
  }
  if (pathname === '/robots.txt') return { action: 'robots' };
  if (pathname === '/sitemap.xml') return { action: 'sitemap' };
  if (pathname === '/') return { action: 'home' };
  if (ASSET_FILES.includes(pathname) || ASSET_DIRS.some((d) => pathname.startsWith(d))) return { action: 'asset' };
  // Nothing under .well-known vouches for this domain (no app links, no OAuth metadata).
  if (pathname.startsWith('/.well-known/')) return { action: 'not-found' };

  const page = matchSitesPage(pathname);
  if (page) {
    return page.path === pathname
      ? { action: 'page', page }
      : { action: 'redirect', location: `https://${config.host}${page.path}${search}`, permanentAllowed: false };
  }
  // Files of the product (sw.js, manifests, feeds) and malformed page addresses do not exist here.
  if (/\.[a-z0-9]+$/i.test(pathname) || /^\/(lp|book)(\/|$)/.test(pathname)) return { action: 'not-found' };
  // The target host is a constant, so the request cannot choose where this points.
  return { action: 'redirect', location: `https://vireek.com${pathname}${search}`, permanentAllowed: false };
}
