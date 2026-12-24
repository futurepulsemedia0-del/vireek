// src/lib/hosts.ts
// Single registry of Vireek hostnames. Read by the SPA (link origins) and by worker/ (routing).
// Pure and dependency-free: it must run in the browser, in a Cloudflare Worker and under `node --test`.
// Every optional host is OFF unless its id is listed in ENABLED_HOSTS (Worker) / VITE_ENABLED_HOSTS (build).

export const PUBLIC_HOST = 'vireek.com';
export const WWW_HOST = `www.${PUBLIC_HOST}`;
export const APP_HOST = `app.${PUBLIC_HOST}`;

/** Hosts that can be switched on. The apex and www are always on and are not listed here. */
export type OptionalHostId = 'app';

export interface HostDefinition {
  readonly id: OptionalHostId;
  readonly hostname: string;
  /** Every response from this host carries X-Robots-Tag and no sitemap is served. */
  readonly noindex: boolean;
}

export const OPTIONAL_HOSTS: readonly HostDefinition[] = [{ id: 'app', hostname: APP_HOST, noindex: true }];

/** Signed-in and auth routes the app host may serve (each entry also covers its sub-paths). */
export const APP_ROUTE_PREFIXES: readonly string[] = [
  '/dashboard', '/tech', '/staff', '/partner-portal', '/onboarding', '/welcome-setup',
  '/login', '/signup', '/forgot-password', '/reset-password', '/sso-login', '/verify-email', '/mfa',
  '/oauth/authorize', '/offline', '/offline.html', '/maintenance', '/error',
];

const APP_ASSET_DIRS: readonly string[] = ['/assets/', '/fonts/', '/icons/', '/brand/', '/images/', '/audio/', '/copy/'];
// No .html and no .xml on purpose: prerendered marketing pages and feeds belong to the public host.
const STATIC_EXT = /\.(?:js|css|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|json|webmanifest|txt|mp3|mp4|wasm|vtt|pdf)$/i;
const APP_WELL_KNOWN: readonly string[] = [
  '/.well-known/security.txt',
  '/.well-known/apple-app-site-association',
  '/.well-known/assetlinks.json',
  '/.well-known/apple-developer-merchantid-domain-association', // Apple Pay on billing screens
];

/** Parses "app" or "app,other". Unknown ids are ignored so a typo can never enable anything. */
export function parseEnabledHosts(raw: string | null | undefined): ReadonlySet<OptionalHostId> {
  const known = new Set<string>(OPTIONAL_HOSTS.map((h) => h.id));
  const ids = (raw ?? '').split(',').map((s) => s.trim().toLowerCase()).filter((s) => known.has(s));
  return new Set(ids as OptionalHostId[]);
}

/** The enabled optional host for this hostname, or null (unknown, preview, localhost, apex, or switched off). */
export function activeHost(hostname: string, enabled: ReadonlySet<OptionalHostId>): HostDefinition | null {
  const name = hostname.toLowerCase();
  return OPTIONAL_HOSTS.find((h) => h.hostname === name && enabled.has(h.id)) ?? null;
}

export function isAppHostPath(pathname: string): boolean {
  if (pathname.startsWith('/.well-known/')) return APP_WELL_KNOWN.includes(pathname);
  if (APP_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  if (APP_ASSET_DIRS.some((d) => pathname.startsWith(d))) return true;
  // Root-level files only (sw.js, favicon.ico, site.webmanifest ...), never /book/x.json and the like.
  return pathname.lastIndexOf('/') === 0 && STATIC_EXT.test(pathname);
}

export type HostDecision =
  | { action: 'default' }
  | { action: 'serve'; noindex: boolean }
  | { action: 'redirect'; location: string }
  | { action: 'robots'; body: string }
  | { action: 'not-found' };

export function decideHost(url: URL, method: string, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  const host = activeHost(url.hostname, enabled);
  if (!host) return { action: 'default' };

  const isRead = method === 'GET' || method === 'HEAD';
  const { pathname, search } = url;

  // Crawlers must be allowed to fetch pages, otherwise they never see the noindex header.
  if (pathname === '/robots.txt') return { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  if (isRead && pathname === '/') return { action: 'redirect', location: `${url.origin}/dashboard${search}` };
  if (isAppHostPath(pathname)) return { action: 'serve', noindex: host.noindex };
  // A redirected POST would silently become a GET, so writes are refused instead.
  if (!isRead) return { action: 'not-found' };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}

/** Origin for links that leave the product (emails, SMS, QR, NFC, embeds). Never an enabled private host. */
export function publicOriginFor(
  currentOrigin: string,
  hostname: string,
  enabled: ReadonlySet<OptionalHostId>,
  publicOrigin: string,
): string {
  return activeHost(hostname, enabled) ? publicOrigin : currentOrigin;
}
