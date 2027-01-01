// src/lib/hosts.ts
// Single registry of Vireek hostnames. Read by the SPA (link origins) and by worker/ (routing).
// Pure and dependency-free: it must run in the browser, in a Cloudflare Worker and under `node --test`.
// Every optional host is OFF unless its id is listed in ENABLED_HOSTS (Worker) / VITE_ENABLED_HOSTS (build).

import { TRUST_HOSTNAME, decideApexForTrust, decideTrustHost, type TrustDecision } from './trustRoutes.ts';
import { LEGAL_HOST, LEGAL_HUB_PATH, LEGAL_PATHS, isLegalPath, legalUrl, stripTrailingSlash } from './legalRoutes.ts';
import { CAREERS_HOSTNAME, decideApexForCareers, decideCareersHost, type CareersDecision } from './careersRoutes.ts';
import { HOOKS_HOSTNAME } from './hooksRoutes.ts';
import { CDN_HOSTNAME } from './cdnRoutes.ts';
import { MCP_HOSTNAME } from './mcpRoutes.ts';
import { FILES_HOST } from './filesHost.ts';
import { SHOP_HOSTNAME } from './shopRoutes.ts';
import { INVESTORS_HOSTNAME } from './investorsRoutes.ts';
import { GO_HOSTNAME } from './goRoutes.ts';
import { AUTH_HOSTNAME, decideAuthHost } from './authHost.ts';
import { SECURITY_HOSTNAME, decideSecurityHost } from './securityRoutes.ts';
import { BILLING_HOSTNAME, decideBillingHost } from './billingRoutes.ts';
import { SITES_PLANNED_HOSTNAME } from './sitesRoutes.ts';
import { MARKETPLACE_HOSTNAME, decideMarketplaceHost, decideOldMarketplace, stripMarketplaceFromSitemap, type MarketplaceDecision } from './marketplaceRoutes.ts';
import { ACADEMY_HOSTNAME, decideAcademyHost, decideApexForAcademy, stripAcademyFromSitemap, type AcademyDecision } from './academyRoutes.ts';
import { rewriteTrustUrls, stripMovedFromSitemap } from './trustRoutes.ts';
import {
  INTEGRATIONS_HOSTNAME, decideApexForIntegrations, decideIntegrationsHost, rewriteIntegrationUrls, stripIntegrationsFromSitemap,
} from './integrationRoutes.ts';
import { PAY_HOSTNAME, decideApexForPay, decidePayHost, type PayDecision } from './payRoutes.ts';
import { COMMUNITY_HOSTNAME, decideApexForCommunity, decideCommunityHost, type CommunityDecision } from './communityRoutes.ts';

export const PUBLIC_HOST = 'vireek.com';
export const WWW_HOST = `www.${PUBLIC_HOST}`;
export const APP_HOST = `app.${PUBLIC_HOST}`;
export const SUPPORT_HOST = `support.${PUBLIC_HOST}`;
/** VIREEK ONE, the private staff console. Routed by worker/one.ts. */
export const ONE_HOST = `one.${PUBLIC_HOST}`;
/** Sends transactional mail (DNS records only). Not a website: see docs/MAIL_SUBDOMAIN.md. */
export const MAIL_HOST = `mail.${PUBLIC_HOST}`;
/** Second address of platform.vireek.com. Redirect only: see docs/CONSOLE_SUBDOMAIN.md. */
export const CONSOLE_HOST = `console.${PUBLIC_HOST}`;
/** Alias of platform.vireek.com: only redirects there, never serves a page. */
export const DEVELOPERS_HOST = `developers.${PUBLIC_HOST}`;
/** Alias of the account page on the app host: only redirects there. */
export const ACCOUNTS_HOST = `accounts.${PUBLIC_HOST}`;
/** Alias of platform.vireek.com/docs: only redirects there, never serves a page. */
export const DOCS_HOST = `docs.${PUBLIC_HOST}`;
/** Pre-release environment. Served only by worker/staging.ts: see docs/STAGING_SUBDOMAIN.md. */
export const STAGING_SUBDOMAIN_HOST = `staging.${PUBLIC_HOST}`;
/** Hosts that can be switched on. The apex and www are always on and are not listed here. */
export type OptionalHostId = 'app' | 'status' | 'platform' | 'mail' | 'trust' | 'legal' | 'partners' | 'sandbox' | 'careers' | 'files' | 'cdn' | 'mcp' | 'hooks' | 'www' | 'console' | 'developers' | 'accounts' | 'docs' | 'security' | 'billing' | 'auth' | 'support' | 'integrations' | 'sites' | 'one' | 'pay' | 'marketplace'| 'academy' | 'api' | 'community' | 'shop' | 'investors' | 'go' | 'staging' | 'portal';

export interface HostDefinition {
  readonly id: OptionalHostId;
  readonly hostname: string;
  /** Every response from this host carries X-Robots-Tag and no sitemap is served. */
  readonly noindex: boolean;
  /** No pages: only the root redirect, robots.txt and a fixed list of files are answered. */
  readonly infrastructure?: boolean;
  /** Second address of the public host: reads move there, nothing is served under this name. */
  readonly aliasOfPublic?: boolean;
}

export const OPTIONAL_HOSTS: readonly HostDefinition[] = [
  // Customer token pages. Routed by worker/portal.ts (rules in ./portalRoutes.ts).
  { id: 'portal', hostname: `portal.${PUBLIC_HOST}`, noindex: true },
  // Redirects only while "platform" is enabled as well.
  { id: 'console', hostname: CONSOLE_HOST, noindex: false },
  // Store. Routed by worker/shop.ts (rules in ./shopRoutes.ts); answers only a 404 "not open yet" page until the catalog is filled.
  { id: 'shop', hostname: SHOP_HOSTNAME, noindex: false },
  // Investor relations. Routed by worker/investors.ts (rules in ./investorsRoutes.ts).
  { id: 'investors', hostname: INVESTORS_HOSTNAME, noindex: false },
  // Short links. Routed by worker/go.ts (rules in ./goRoutes.ts).
  { id: 'go', hostname: GO_HOSTNAME, noindex: true },
  // Off = the older 301 in worker/seo-routing.ts keeps applying. See docs/WWW_SUBDOMAIN.md.
  { id: 'www', hostname: WWW_HOST, noindex: false, aliasOfPublic: true },
  { id: 'app', hostname: APP_HOST, noindex: true },
  { id: 'mail', hostname: MAIL_HOST, noindex: true, infrastructure: true },
  // Served by its own static deployment (wrangler.status.jsonc). Enabling it only moves the old /status URLs.
  { id: 'status', hostname: `status.${PUBLIC_HOST}`, noindex: false },
  { id: 'platform', hostname: `platform.${PUBLIC_HOST}`, noindex: false },
  { id: 'trust', hostname: TRUST_HOSTNAME, noindex: false },
  // Public integration catalog (rules in ./integrationRoutes.ts).
  { id: 'integrations', hostname: INTEGRATIONS_HOSTNAME, noindex: false },
  { id: 'legal', hostname: LEGAL_HOST, noindex: false },
  // Routed by worker/partners.ts (rules in ./partnersRoutes.ts).
  { id: 'partners', hostname: `partners.${PUBLIC_HOST}`, noindex: false },
  // Routed by worker/sandbox.ts (rules in ./sandboxRoutes.ts).
  { id: 'sandbox', hostname: `sandbox.${PUBLIC_HOST}`, noindex: false },
  // Rules in ./careersRoutes.ts.
  { id: 'careers', hostname: CAREERS_HOSTNAME, noindex: false },
  // Webhook paths are answered by worker/hooks.ts (rules in ./hooksRoutes.ts); the rest is infrastructure.
  { id: 'hooks', hostname: HOOKS_HOSTNAME, noindex: true, infrastructure: true },
  // Customer-site scripts. Routed by worker/cdn.ts (rules in ./cdnRoutes.ts); other paths are the R2 bucket.
  { id: 'cdn', hostname: CDN_HOSTNAME, noindex: true },
  // MCP and OAuth front door. Routed by worker/mcp.ts (rules in ./mcpRoutes.ts).
  { id: 'mcp', hostname: MCP_HOSTNAME, noindex: true },
  // Storage pass-through in worker/files.ts; this entry covers root, robots.txt and icons.
  { id: 'files', hostname: FILES_HOST, noindex: true, infrastructure: true },
  // Alias only (see decideDevelopersHost). It has no pages, assets or sitemap of its own.
  { id: 'developers', hostname: DEVELOPERS_HOST, noindex: false },
  // Alias only (see decideAccountsHost).
  { id: 'accounts', hostname: ACCOUNTS_HOST, noindex: true },
  // Alias only (see decideDocsHost). Needs 'platform' too.
  { id: 'docs', hostname: DOCS_HOST, noindex: false },
  // Alias of trust.vireek.com/security, no pages of its own (rules in ./securityRoutes.ts). Needs 'trust' too.
  { id: 'security', hostname: SECURITY_HOSTNAME, noindex: false },
  // Alias of the billing screens on the app host (rules in ./billingRoutes.ts). Needs 'app' too.
  { id: 'billing', hostname: BILLING_HOSTNAME, noindex: true },
  // Customer pages on their own domain. Routed by worker/sites.ts (rules in ./sitesRoutes.ts). The live name
  // comes from SITES_HOST; this entry records the reserved one.
  { id: 'sites', hostname: SITES_PLANNED_HOSTNAME, noindex: false },
  // Public help center: /help moves to the root of this host.
  { id: 'support', hostname: SUPPORT_HOST, noindex: false },
  // Redirect-only alias of the app host's auth screens. Rules in ./authHost.ts; needs "app" to be enabled too.
  { id: 'auth', hostname: AUTH_HOSTNAME, noindex: true },
  // Private staff console. Routed by worker/one.ts; fails closed without Cloudflare Access.
  { id: 'one', hostname: ONE_HOST, noindex: true },
  // Customer payment pages (rules in ./payRoutes.ts). Payment links are marked noindex by the Worker.
  { id: 'pay', hostname: PAY_HOSTNAME, noindex: false },
  // Read by worker/staging.ts only. The production Worker refuses this name whatever the flags say.
  { id: 'staging', hostname: STAGING_SUBDOMAIN_HOST, noindex: true },
  // Public REST API. Routed by worker/api.ts (rules in ./apiRoutes.ts).
  { id: 'api', hostname: `api.${PUBLIC_HOST}`, noindex: true, infrastructure: true },
  // Public app directory (rules in ./marketplaceRoutes.ts).
  { id: 'marketplace', hostname: MARKETPLACE_HOSTNAME, noindex: false },
    // Public video lessons (rules in ./academyRoutes.ts).
  { id: 'academy', hostname: ACADEMY_HOSTNAME, noindex: false },
  // Public community page and signed-in forum (rules in ./communityRoutes.ts).
  { id: 'community', hostname: COMMUNITY_HOSTNAME, noindex: false },
];

/** Exact files an infrastructure host serves. Mail clients and browsers ask for the icons. */
const INFRA_FILES: readonly string[] = ['/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/.well-known/security.txt'];

/** Signed-in and auth routes the app host may serve (each entry also covers its sub-paths). */
export const APP_ROUTE_PREFIXES: readonly string[] = [
  '/dashboard', '/tech', '/staff', '/partner-portal', '/onboarding', '/welcome-setup',
  '/login', '/signup', '/forgot-password', '/reset-password', '/sso-login', '/verify-email', '/mfa',
  '/oauth/authorize', '/offline', '/offline.html', '/maintenance', '/error',
  // Signed-in legal screens stay with the session.
  '/legal/accept', '/legal/msa-acceptance',
  // Signed-in screens outside /dashboard, and the team invite flow.
  '/checkout', '/invite', '/supplier-portal', '/valuation', '/accounting/fixed-assets', '/safety/sds', '/dev/emails',
];

/** Status screens answer on both hosts, so they never move away from the public host. */
const SHARED_STATUS_ROUTES: readonly string[] = ['/offline', '/offline.html', '/maintenance', '/error'];
/** Routes that leave vireek.com for the app host once APP_REDIRECT is set. */
export const APP_MOVED_PREFIXES: readonly string[] = APP_ROUTE_PREFIXES.filter((p) => !SHARED_STATUS_ROUTES.includes(p));

// App host only. Not part of isStaticFile(): trust, legal, support and careers share that function.
const APP_ONLY_PATHS: readonly string[] = ['/index.html', '/badge'];
const APP_ONLY_DIRS: readonly string[] = ['/embed/', '/badge-api/'];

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

/** Build assets and root static files (sw.js, favicon.ico, site.webmanifest ...), never /book/x.json and the like. */
function isStaticFile(pathname: string): boolean {
  if (APP_ASSET_DIRS.some((d) => pathname.startsWith(d))) return true;
  return pathname.lastIndexOf('/') === 0 && STATIC_EXT.test(pathname);
}

const matchesPrefix = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function isMovedPath(pathname: string): boolean {
  return APP_MOVED_PREFIXES.some((p) => matchesPrefix(pathname, p));
}

export function isAppHostPath(pathname: string): boolean {
  if (pathname.startsWith('/.well-known/')) return APP_WELL_KNOWN.includes(pathname);
  if (APP_ROUTE_PREFIXES.some((p) => matchesPrefix(pathname, p))) return true;
  if (APP_ONLY_PATHS.includes(pathname) || APP_ONLY_DIRS.some((d) => pathname.startsWith(d))) return true;
  return isStaticFile(pathname);
}

export type HostDecision =
  | { action: 'default' }
  | { action: 'serve'; noindex: boolean }
  | { action: 'redirect'; location: string; canBePermanent?: boolean }
  | { action: 'legal-serve'; assetPath: string; canonical: string | null }
  | { action: 'sitemap'; body: string }
  | { action: 'robots'; body: string }
  | { action: 'not-found' }
  /** one.vireek.com page or asset, served by worker/one.ts. */
  | { action: 'one' }
  /** Help page: serve the prerendered file of the apex path `source`. */
  | { action: 'page'; source: string }
  | { action: 'file'; path: string }
  /** location null = refused (404). */
  | { action: 'alias'; location: string | null }
  | { action: 'alias-redirect'; location: string }
  | TrustDecision
  | CareersDecision
  | MarketplaceDecision
  | AcademyDecision
  | PayDecision
  | CommunityDecision;

/** "/help" -> "/", "/help/x" -> "/x" (trailing slashes dropped). null for every other path. */
export function supportPathFor(pathname: string): string | null {
  const match = pathname.match(/^\/help(?:\/([^/]*))?\/*$/);
  return match ? `/${match[1] ?? ''}` : null;
}

/** Canonical URL of a help path (may carry a #hash) for this build. */
export function helpCanonical(path: string, enabled: ReadonlySet<OptionalHostId>): string {
  const [pathname, hash] = path.split('#');
  const clean = enabled.has('support') ? supportPathFor(pathname) : null;
  const base = clean === null ? `https://${PUBLIC_HOST}${pathname}` : `https://${SUPPORT_HOST}${clean}`;
  return hash ? `${base}#${hash}` : base;
}

const isPublicHostname = (hostname: string) => hostname === PUBLIC_HOST || hostname === WWW_HOST;

/** Apex /help -> support host. Reads only; browsers keep the #hash across the redirect. */
function helpMove(url: URL, method: string, enabled: ReadonlySet<OptionalHostId>): HostDecision | null {
  const clean = supportPathFor(url.pathname);
  const move = enabled.has('support') && clean !== null && isPublicHostname(url.hostname.toLowerCase()) && (method === 'GET' || method === 'HEAD');
  return move ? { action: 'redirect', location: `https://${SUPPORT_HOST}${clean}${url.search}` } : null;
}

function decideSupport(url: URL, method: string): HostDecision {
  const { pathname, search } = url;
  // Writes are never redirected: nothing on this host accepts them.
  if (method !== 'GET' && method !== 'HEAD') return { action: 'not-found' };
  if (pathname === '/robots.txt') {
    return { action: 'robots', body: `User-agent: *\nAllow: /\n\nSitemap: https://${SUPPORT_HOST}/sitemap.xml\n` };
  }
  if (pathname === '/sitemap.xml') return { action: 'file', path: '/sitemap-support.xml' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt' ? { action: 'serve', noindex: false } : { action: 'not-found' };
  }
  const moved = supportPathFor(pathname) ?? (pathname.length > 1 && pathname.endsWith('/') ? pathname.replace(/\/+$/, '') || '/' : null);
  if (moved !== null && moved !== pathname) return { action: 'redirect', location: `${url.origin}${moved}${search}` };
  if (pathname === '/') return { action: 'page', source: '/help' };
  if (/^\/[a-z0-9-]+$/.test(pathname)) return { action: 'page', source: `/help${pathname}` };
  if (isStaticFile(pathname)) return { action: 'serve', noindex: false };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}

export type ClientHostAction =
  | { kind: 'pass' }
  | { kind: 'help' }
  | { kind: 'rewrite'; to: string }
  | { kind: 'leave'; url: string };

/**
 * In-app navigation counterpart of decideHost (the Worker never sees SPA navigations).
 * `initial` = first document load: the Worker already routed it, so never bounce it again (no loops).
 */
export function clientHostAction(o: {
  hostname: string;
  pathname: string;
  search: string;
  hash: string;
  initial: boolean;
  enabled: ReadonlySet<OptionalHostId>;
}): ClientHostAction {
  const hostname = o.hostname.toLowerCase();
  const clean = supportPathFor(o.pathname);
  if (activeHost(hostname, o.enabled)?.id !== 'support') {
    return o.enabled.has('support') && clean !== null && isPublicHostname(hostname)
      ? { kind: 'leave', url: `https://${SUPPORT_HOST}${clean}${o.search}${o.hash}` }
      : { kind: 'pass' };
  }
  if (clean !== null) return { kind: 'rewrite', to: `${clean}${o.search}${o.hash}` };
  if (o.initial || /^\/[a-z0-9-]*$/.test(o.pathname)) return { kind: 'help' };
  return { kind: 'leave', url: `https://${PUBLIC_HOST}${o.pathname}${o.search}${o.hash}` };
}

const STATUS_MOVES: Readonly<Record<string, string>> = { '/status': '/', '/status/unsubscribe': '/unsubscribe' };

/** New address of an old status page on the public host, or null. Exact paths only: /status/v1/* is the API. */
export function statusRedirectFor(url: URL, enabled: ReadonlySet<OptionalHostId>): string | null {
  if (!enabled.has('status') || (url.hostname !== PUBLIC_HOST && url.hostname !== WWW_HOST)) return null;
  const path = STATUS_MOVES[url.pathname.replace(/\/+$/, '')];
  return path ? `https://status.${PUBLIC_HOST}${path}${url.search}${url.hash}` : null;
}
/** Same path and query on the public host, without a trailing slash. The target host is a constant. */
function publicAliasLocation(url: URL): string {
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return `https://${PUBLIC_HOST}${path}${url.search}`;
}
/** console.vireek.com: reads move to the same path on the platform host, which then applies its own rules. */
function decideConsoleHost(url: URL, isRead: boolean, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  // Never send visitors to a host that is not live.
  if (!enabled.has('platform')) return { action: 'default' };
  // Writes and .well-known files are never redirected. Only security.txt is answered here.
  if (url.pathname.startsWith('/.well-known/')) {
    return isRead && url.pathname === '/.well-known/security.txt' ? { action: 'serve', noindex: true } : { action: 'not-found' };
  }
  if (!isRead) return { action: 'not-found' };
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return { action: 'alias-redirect', location: `https://platform.${PUBLIC_HOST}${path}${url.search}` };
}
function legalSitemap(): string {
  // /legal/company is behind a build flag the Worker cannot see, so it is not advertised here.
  const urls = [LEGAL_HUB_PATH, ...LEGAL_PATHS.filter((p) => p !== '/legal/company')]
    .map((p) => `  <url><loc>${legalUrl(p)}</loc></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/** legal.vireek.com: documents and their assets only. Everything else returns to the apex; writes are refused. */
function decideLegalHost(url: URL, isRead: boolean): HostDecision {
  const { pathname, search, origin } = url;
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') {
    return { action: 'robots', body: `User-agent: *\nAllow: /\nSitemap: ${legalUrl('/')}sitemap.xml\n` };
  }
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: legalSitemap() };
  // .well-known is never redirected.
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt'
      ? { action: 'legal-serve', assetPath: pathname, canonical: null }
      : { action: 'not-found' };
  }
  if (pathname === '/') return { action: 'legal-serve', assetPath: LEGAL_HUB_PATH, canonical: legalUrl('/') };

  const clean = stripTrailingSlash(pathname);
  if (clean === LEGAL_HUB_PATH) return { action: 'redirect', location: `${origin}/${search}`, canBePermanent: true };
  if (LEGAL_PATHS.includes(clean)) {
    return clean === pathname
      ? { action: 'legal-serve', assetPath: clean, canonical: legalUrl(clean) }
      : { action: 'redirect', location: `${origin}${clean}${search}`, canBePermanent: true };
  }
  if (isStaticFile(pathname)) return { action: 'legal-serve', assetPath: pathname, canonical: null };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}

export type LegalNavigation = { action: 'stay' } | { action: 'hub' } | { action: 'leave'; url: string };

/** Client-side (SPA navigation) counterpart of the Worker rules. */
export function legalNavigation(
  hostname: string,
  pathname: string,
  search: string,
  hash: string,
  enabled: ReadonlySet<OptionalHostId>,
): LegalNavigation {
  if (!enabled.has('legal')) return { action: 'stay' };
  const name = hostname.toLowerCase();
  const clean = stripTrailingSlash(pathname);
  if (name === LEGAL_HOST) {
    if (clean === '/' || clean === LEGAL_HUB_PATH) return { action: 'hub' };
    if (LEGAL_PATHS.includes(clean) || ['/offline', '/maintenance', '/error'].includes(clean)) return { action: 'stay' };
    return { action: 'leave', url: `https://${PUBLIC_HOST}${pathname}${search}${hash}` };
  }
  // Preview deployments and localhost are never moved.
  if ((name === PUBLIC_HOST || name === WWW_HOST) && isLegalPath(clean)) {
    return { action: 'leave', url: `${legalUrl(clean)}${search}${hash}` };
  }
  return { action: 'stay' };
}
/**
 * developers.vireek.com -> platform.vireek.com with the same path and query. The destination origin is a
 * constant, so nothing in the request can change where this points. Off until the platform host is on too.
 */
function decideDevelopersHost(url: URL, isRead: boolean, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  // A redirected write would silently become a GET, so writes are refused.
  if (!isRead || !enabled.has('platform')) return { action: 'alias', location: null };
  const path = url.pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
  // .well-known files vouch for the host that serves them; only the security contact is forwarded.
  if (path.startsWith('/.well-known/') && path !== '/.well-known/security.txt') return { action: 'alias', location: null };
  // platform.vireek.com shows the developer home at "/", so /developers goes there in one hop.
  const target = path === '/developers' ? '/' : path;
  return { action: 'alias', location: `https://platform.${PUBLIC_HOST}${target}${url.search}` };
}
/** The only addresses the accounts alias answers. Account management has no sub-pages. */
const ACCOUNTS_PATHS: readonly string[] = ['/', '/account', '/dashboard/account'];

/**
 * accounts.vireek.com -> app.vireek.com/dashboard/account, keeping the query. The destination is a constant.
 * Off until the app host is on too.
 */
function decideAccountsHost(url: URL, isRead: boolean, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  const path = url.pathname.replace(/(.)\/+$/, '$1');
  if (!isRead || !enabled.has('app') || !ACCOUNTS_PATHS.includes(path)) return { action: 'alias', location: null };
  return { action: 'alias', location: `https://${APP_HOST}/dashboard/account${url.search}` };
}
/** Addresses that keep their own path on the platform host. Everything else lands under /docs. */
const DOCS_SAME_PATHS: readonly string[] = [
  '/sdks', '/developers/quickstarts', '/developers/api-basics', '/developers/api-reference',
  '/developers/webhooks', '/developers/cli', '/developers/changelog',
  '/robots.txt', '/sitemap.xml', '/favicon.ico', '/favicon.svg', '/.well-known/security.txt',
];

/** docs.vireek.com -> platform.vireek.com/docs. The destination origin is a constant: no open redirect. */
function decideDocsHost(url: URL, isRead: boolean, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  if (!isRead || !enabled.has('platform')) return { action: 'alias', location: null };
  const path = url.pathname.replace(/\/{2,}/g, '/').replace(/(.)\/$/, '$1');
  if (path.startsWith('/.well-known/') && path !== '/.well-known/security.txt') return { action: 'alias', location: null };
  let target = `/docs${path}`;
  if (path === '/') target = '/docs';
  else if (path === '/developers') target = '/';
  else if (path === '/docs' || path.startsWith('/docs/') || DOCS_SAME_PATHS.includes(path)) target = path;
  return { action: 'alias', location: `https://platform.${PUBLIC_HOST}${target}${url.search}` };
}

/** Staff paths that do not live under /staff. Mirrors ALIASES in scripts/one/staff-routes.mjs. */
export const LEGACY_STAFF_ALIASES: Readonly<Record<string, string>> = { '/dashboard/hiring': '/hiring', '/dashboard/sarah/studio': '/sarah/studio', '/dashboard/design-system': '/design-system' };

/** Path on the staff console for a legacy staff path, or null when the path is not a staff page. */
export function toConsolePath(pathname: string): string | null {
  if (Object.prototype.hasOwnProperty.call(LEGACY_STAFF_ALIASES, pathname)) return LEGACY_STAFF_ALIASES[pathname];
  if (pathname !== '/staff' && !pathname.startsWith('/staff/')) return null;
  // Leading slashes are collapsed so the result can never become a protocol-relative URL.
  return `/${pathname.slice('/staff'.length).replace(/^[/\\]+/, '')}`;
}

/** Absolute console URL for a legacy staff URL on a production host, or null. Preview and localhost never move. */
export function consoleRedirect(url: URL, enabled: ReadonlySet<OptionalHostId>): string | null {
  if (!enabled.has('one')) return null;
  const name = url.hostname.toLowerCase();
  if (name !== PUBLIC_HOST && name !== WWW_HOST && name !== APP_HOST) return null;
  const path = toConsolePath(url.pathname);
  return path === null ? null : `https://${ONE_HOST}${path}${url.search}`;
}

const CUSTOMER_PREFIXES: readonly string[] = ['/dashboard', '/tech', '/partner-portal', '/onboarding', '/welcome-setup', '/signup'];

/** Customer-product paths that the staff console hands back to the product host. */
export function isCustomerPath(pathname: string): boolean {
  if (pathname === '/dashboard/settings/security' || toConsolePath(pathname) !== null) return false;
  return CUSTOMER_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function customerOrigin(enabled: ReadonlySet<OptionalHostId>, publicHost: string, appHost: string): string {
  return `https://${enabled.has('app') ? appHost : publicHost}`;
}

function decideOneHost(url: URL, isRead: boolean): HostDecision {
  const { pathname, search, origin } = url;
  // Nothing on this host accepts writes, and writes are never redirected.
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  const clean = toConsolePath(pathname);
  if (clean !== null) return { action: 'redirect', location: `${origin}${clean}${search}` };
  return { action: 'one' };
}

export function decideHost(url: URL, method: string, enabled: ReadonlySet<OptionalHostId>): HostDecision {
  const isRead = method === 'GET' || method === 'HEAD';
  const moved = isRead ? statusRedirectFor(url, enabled) : null;
  if (moved) return { action: 'redirect', location: moved };
  // Old staff URLs move to the console. Writes and /.well-known are never moved.
  const staffMoved = isRead ? consoleRedirect(url, enabled) : null;
  if (staffMoved) return { action: 'redirect', location: staffMoved };

  const host = activeHost(url.hostname, enabled);
  // The alias follows the public host's moves first, so an old address is reached in one hop.
  if (!host || host.aliasOfPublic) {
    // Before trust: both can claim the apex /sitemap.xml, and the Worker strips each enabled move from it.
    const careers = enabled.has('careers') && decideApexForCareers(url, isRead);
    if (careers) return careers;
    const academy = enabled.has('academy') && decideApexForAcademy(url, isRead);
    if (academy) return academy;
    const trust = enabled.has('trust') && decideApexForTrust(url, isRead);
    if (trust) return trust;
    const marketplace = enabled.has('marketplace') && decideOldMarketplace(url, isRead);
    if (marketplace) return marketplace;
    const integrations = enabled.has('integrations') && decideApexForIntegrations(url, isRead);
    if (integrations) return integrations;
    const pay = enabled.has('pay') && decideApexForPay(url, isRead);
    if (pay) return pay;
    const community = enabled.has('community') && decideApexForCommunity(url, isRead);
    if (community) return community;
    // Old apex addresses move to the legal host. Writes are never redirected.
    const name = url.hostname.toLowerCase();
    if (isRead && enabled.has('legal') && (name === PUBLIC_HOST || name === WWW_HOST) && isLegalPath(url.pathname)) {
      return { action: 'redirect', location: `${legalUrl(url.pathname)}${url.search}`, canBePermanent: true };
    }
    // Writes keep their current handling: a redirected POST would silently become a GET.
    const help = helpMove(url, method, enabled);
    if (help) return help;
    if (host && isRead) return { action: 'alias-redirect', location: publicAliasLocation(url) };
    return { action: 'default' };
  }
    if (host.id === 'staging') return { action: 'not-found' };
    if (host.id === 'one') return decideOneHost(url, isRead);
    if (host.id === 'console') return decideConsoleHost(url, isRead, enabled);
  if (host.id === 'status' || host.id === 'platform' || host.id === 'partners' || host.id === 'sandbox' || host.id === 'cdn' || host.id === 'mcp' || host.id === 'sites') return { action: 'default' };
  // Answered completely by their own handlers in worker/ before this function is reached.
  if (host.id === 'shop' || host.id === 'investors' || host.id === 'go') return { action: 'default' };
  if (host.id === 'developers') return decideDevelopersHost(url, isRead, enabled);
  if (host.id === 'accounts') return decideAccountsHost(url, isRead, enabled);
  if (host.id === 'docs') return decideDocsHost(url, isRead, enabled);
  if (host.id === 'community') return decideCommunityHost(url, isRead, isStaticFile);
  if (host.id === 'trust') return decideTrustHost(url, isRead, isStaticFile);
  if (host.id === 'pay') return decidePayHost(url, isRead, isStaticFile(url.pathname));
  if (host.id === 'marketplace') return decideMarketplaceHost(url, isRead, isStaticFile);
  if (host.id === 'integrations') {
    if (!enabled.has('marketplace')) return decideIntegrationsHost(url, isRead, isStaticFile);
    const moved = decideOldMarketplace(url, isRead);
    if (moved) return moved;
    const decision = decideIntegrationsHost(url, isRead, isStaticFile);
    return decision.action === 'sitemap' ? { ...decision, body: stripMarketplaceFromSitemap(decision.body) } : decision;
  }
  if (host.id === 'legal') return decideLegalHost(url, isRead);
  if (host.id === 'support') return decideSupport(url, method);
  if (host.id === 'careers') return decideCareersHost(url, isRead, isStaticFile);
  if (host.id === 'academy') return decideAcademyHost(url, isRead, isStaticFile);
  // The destination only exists while the trust host is live; until then this host changes nothing.
  if (host.id === 'security') return enabled.has('trust') ? decideSecurityHost(url, isRead) : { action: 'default' };
  const { pathname, search } = url;
  // Must stay above the app-host rules below, which would otherwise treat this host like app.vireek.com.
  if (host.id === 'billing') return enabled.has('app') ? decideBillingHost(url, isRead, APP_HOST) : { action: 'default' };

  // Crawlers must be allowed to fetch pages, otherwise they never see the noindex header.
  if (pathname === '/robots.txt') return { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  if (host.id === 'auth') {
    return decideAuthHost(url, isRead, enabled.has('app') ? `https://${APP_HOST}` : null, INFRA_FILES);
  }
  if (host.infrastructure) {
    if (!isRead) return { action: 'not-found' };
    // The query is dropped on purpose: nothing a mail link carries should be forwarded from here.
    if (pathname === '/') return { action: 'redirect', location: `https://${PUBLIC_HOST}/` };
    return INFRA_FILES.includes(pathname) ? { action: 'serve', noindex: host.noindex } : { action: 'not-found' };
  }
  if (isRead && pathname === '/') return { action: 'redirect', location: `${url.origin}/dashboard${search}` };
  if (isAppHostPath(pathname)) return { action: 'serve', noindex: host.noindex };
  // Discovery files are never redirected to another origin.
  if (pathname.startsWith('/.well-known/')) return { action: 'not-found' };
  // A redirected POST would silently become a GET, so writes are refused instead.
  if (!isRead) return { action: 'not-found' };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}
/** Canonical, og:url and JSON-LD of a page served on a public subdomain. */
export function rewriteHostUrls(hostname: string, text: string): string {
  if (hostname === TRUST_HOSTNAME) return rewriteTrustUrls(text);
  return hostname === INTEGRATIONS_HOSTNAME ? rewriteIntegrationUrls(text) : text;
}

/** The apex sitemap must not list URLs that now redirect. */
export function stripApexSitemap(xml: string, enabled: ReadonlySet<OptionalHostId>): string {
  const trustFiltered = enabled.has('trust') ? stripMovedFromSitemap(xml) : xml;
  const withoutTrust = enabled.has('marketplace') ? stripMarketplaceFromSitemap(trustFiltered) : trustFiltered;
  const withoutAcademy = enabled.has('academy') ? stripAcademyFromSitemap(withoutTrust) : withoutTrust;
  return enabled.has('integrations') ? stripIntegrationsFromSitemap(withoutAcademy) : withoutAcademy;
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

// ---- apex -> app redirect (second, independent switch) ------------------------------------------------------------

export type RedirectStatus = 302 | 301;

/** Host-only cookie on vireek.com while this browser still holds changes that were never sent. */
export const APEX_HOLD_COOKIE = 'vk_apex_hold';

/** Only "302" and "301" switch the redirect on. */
export function parseRedirectStatus(raw: string | null | undefined): RedirectStatus | null {
  const v = (raw ?? '').trim();
  return v === '302' ? 302 : v === '301' ? 301 : null;
}

export function hasApexHold(cookieHeader: string | null | undefined): boolean {
  return (cookieHeader ?? '').split(';').some((c) => c.trim() === `${APEX_HOLD_COOKIE}=1`);
}

export const isApexHost = (hostname: string): boolean => isPublicHostname(hostname.toLowerCase());

/** Location for a direct page load of a moved route on vireek.com, or null. Writes are never redirected. */
export function apexRedirect(
  url: URL,
  method: string,
  enabled: ReadonlySet<OptionalHostId>,
  status: RedirectStatus | null,
  cookieHeader: string | null,
): string | null {
  if (!status || !enabled.has('app') || !isApexHost(url.hostname)) return null;
  if (method !== 'GET' && method !== 'HEAD') return null;
  // Staff paths belong to the console while that host is on.
  if (!isMovedPath(url.pathname) || consoleRedirect(url, enabled) || hasApexHold(cookieHeader)) return null;
  return `https://${APP_HOST}${url.pathname}${url.search}`;
}

export type ClientHostDecision =
  | { action: 'stay' }
  | { action: 'leave'; to: 'app' | 'public'; url: string }
  | { action: 'internal'; to: string };

/** The same rules for in-app navigation, where the Worker never sees the request. */
export function clientHostDecision(
  loc: { hostname: string; pathname: string; search: string; hash: string },
  enabled: ReadonlySet<OptionalHostId>,
  redirectOn: boolean,
): ClientHostDecision {
  const tail = `${loc.pathname}${loc.search}${loc.hash}`;
  // Only the app host: support, legal, one, ... have their own client rules.
  if (activeHost(loc.hostname, enabled)?.id === 'app') {
    if (loc.pathname === '/') return { action: 'internal', to: `/dashboard${loc.search}${loc.hash}` };
    return isAppHostPath(loc.pathname) ? { action: 'stay' } : { action: 'leave', to: 'public', url: `https://${PUBLIC_HOST}${tail}` };
  }
  const isConsolePath = enabled.has('one') && toConsolePath(loc.pathname) !== null;
  if (redirectOn && enabled.has('app') && isApexHost(loc.hostname) && isMovedPath(loc.pathname) && !isConsolePath) {
    return { action: 'leave', to: 'app', url: `https://${APP_HOST}${tail}` };
  }
  return { action: 'stay' };
}
