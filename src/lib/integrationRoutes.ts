// src/lib/integrationRoutes.ts
// URL map and pure routing rules for integrations.vireek.com.
// Dependency-free: runs in the browser, in a Cloudflare Worker and under `node --test`.
import type { TrustDecision } from './trustRoutes.ts';

export const INTEGRATIONS_HOSTNAME = 'integrations.vireek.com';
export const INTEGRATIONS_ORIGIN = `https://${INTEGRATIONS_HOSTNAME}`;
const APEX = 'vireek.com';

/** Mirrors the slugs in src/lib/integrations.ts (a unit test fails when they drift). */
export const INTEGRATION_SLUGS: readonly string[] = [
  'quickbooks', 'netsuite', 'google-calendar', 'stripe', 'zapier', 'hubspot',
  'salesforce', 'slack', 'microsoft-365', 'twilio', 'jobber', 'servicetitan',
];

/** Old path on vireek.com (also the internal route and prerendered file) -> clean path on the catalog host. */
export const INTEGRATION_PATH_MAP: Readonly<Record<string, string>> = {
  '/integrations': '/',
  '/marketplace': '/marketplace',
  ...Object.fromEntries(INTEGRATION_SLUGS.map((s) => [`/integrations/${s}`, `/${s}`])),
};

const INTERNAL_BY_CLEAN: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(INTEGRATION_PATH_MAP).map(([internal, clean]) => [clean, internal]),
);

const own = (map: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

export const integrationMovedTo = (pathname: string): string | null => own(INTEGRATION_PATH_MAP, stripSlash(pathname));
export const integrationInternalFor = (pathname: string): string | null => own(INTERNAL_BY_CLEAN, pathname);

export const integrationUrl = (cleanPath: string, suffix = ''): string =>
  `${INTEGRATIONS_ORIGIN}${cleanPath === '/' && !suffix ? '' : cleanPath}${suffix}`;

// Longest first. Unknown slugs and look-alikes (/integrations-x) are left untouched.
const MOVED_URL_RE = new RegExp(
  `https://vireek\\.com(${Object.keys(INTEGRATION_PATH_MAP).sort((a, b) => b.length - a.length).join('|')})(?![\\w/-]|\\.\\w)`,
  'g',
);

export const rewriteIntegrationUrls = (text: string): string =>
  text.replace(MOVED_URL_RE, (_all, path: string) => integrationUrl(INTEGRATION_PATH_MAP[path]));

export const stripIntegrationsFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) => {
    const loc = /<loc>\s*https:\/\/vireek\.com([^<\s]*)\s*<\/loc>/.exec(block);
    return loc && integrationMovedTo(loc[1]) ? '' : block;
  });

export const integrationsRobots = (): string => `User-agent: *\nAllow: /\nSitemap: ${INTEGRATIONS_ORIGIN}/sitemap.xml\n`;

export const integrationsSitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(INTEGRATION_PATH_MAP)
    .map((p) => `  <url><loc>${INTEGRATIONS_ORIGIN}${p}</loc></url>`)
    .join('\n')}\n</urlset>\n`;

/** Apex and www while the catalog host is live. Null = leave the request alone. */
export function decideApexForIntegrations(url: URL, isRead: boolean): TrustDecision | null {
  const name = url.hostname.toLowerCase();
  if (!isRead || (name !== APEX && name !== `www.${APEX}`)) return null;
  if (url.pathname === '/sitemap.xml' && name === APEX) return { action: 'apex-sitemap', index: true };
  const clean = integrationMovedTo(url.pathname);
  return clean ? { action: 'redirect', location: integrationUrl(clean, url.search), index: true } : null;
}

/** Requests that arrive on the catalog host itself. */
export function decideIntegrationsHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): TrustDecision {
  const { pathname, search, origin } = url;
  if (pathname.startsWith('/.well-known/') || !isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: integrationsRobots(), index: true };
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: integrationsSitemap(), index: true };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  const bare = stripSlash(pathname);
  const internal = integrationInternalFor(bare);
  if (internal) {
    return bare === pathname
      ? { action: 'serve', noindex: false, assetPath: internal }
      : { action: 'redirect', location: `${origin}${bare}${search}`, index: true };
  }
  const clean = integrationMovedTo(bare);
  if (clean) return { action: 'redirect', location: `${origin}${clean}${search}`, index: true };
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return { action: 'redirect', location: `https://${APEX}${pathname}${search}`, index: true };
}
