// src/lib/trustRoutes.ts
// URL map and pure routing rules for trust.vireek.com.
// Dependency-free: runs in the browser, in the Cloudflare Worker and under `node --test`.

export const TRUST_HOSTNAME = 'trust.vireek.com';
export const TRUST_ORIGIN_URL = `https://${TRUST_HOSTNAME}`;
const APEX = 'vireek.com';

/** Old path on vireek.com (also the internal route and prerendered file) -> clean path on the trust host. */
export const TRUST_PATH_MAP: Readonly<Record<string, string>> = {
  '/trust': '/',
  '/trust/compliance': '/compliance',
  '/trust/security': '/portal',
  '/security': '/security',
  '/security/whitepaper': '/security/whitepaper',
};

const own = (map: Readonly<Record<string, string>>, key: string): string | null =>
  Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;

const INTERNAL_BY_CLEAN: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(TRUST_PATH_MAP).map(([internal, clean]) => [clean, internal]),
);

export const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

/** Clean trust-host path for an old path, or null when the path did not move. */
export const movedTo = (pathname: string): string | null => own(TRUST_PATH_MAP, stripSlash(pathname));
/** Internal route for a clean trust-host path, or null. */
export const internalPathFor = (pathname: string): string | null => own(INTERNAL_BY_CLEAN, pathname);

/** Absolute URL on the trust host. A root target has no trailing slash before ? or #. */
export const trustUrl = (cleanPath: string, suffix = ''): string =>
  `${TRUST_ORIGIN_URL}${cleanPath === '/' && !suffix ? '' : cleanPath}${suffix}`;

// Longest first so "/trust/security" wins over "/trust". The lookahead keeps "/security.txt" untouched.
const MOVED_URL_RE = new RegExp(
  `https://vireek\\.com(${Object.keys(TRUST_PATH_MAP).sort((a, b) => b.length - a.length).join('|')})(?![\\w/-]|\\.\\w)`,
  'g',
);

/** Rewrites moved vireek.com URLs (canonical, og:url, JSON-LD) to their trust-host URL. */
export const rewriteTrustUrls = (text: string): string =>
  text.replace(MOVED_URL_RE, (_all, path: string) => trustUrl(TRUST_PATH_MAP[path]));

/** Drops moved URLs from the apex sitemap, so it never lists a redirect. */
export const stripMovedFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) => {
    const loc = /<loc>\s*https:\/\/vireek\.com([^<\s]*)\s*<\/loc>/.exec(block);
    return loc && movedTo(loc[1]) ? '' : block;
  });

export const trustRobots = (): string => `User-agent: *\nAllow: /\nSitemap: ${TRUST_ORIGIN_URL}/sitemap.xml\n`;

export const trustSitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${Object.values(TRUST_PATH_MAP)
    .map((p) => `  <url><loc>${TRUST_ORIGIN_URL}${p}</loc></url>`)
    .join('\n')}\n</urlset>\n`;

export type TrustDecision =
  | { action: 'serve'; noindex: false; assetPath?: string }
  | { action: 'redirect'; location: string; index: true }
  | { action: 'robots'; body: string; index: true }
  | { action: 'sitemap'; body: string; index: true }
  | { action: 'apex-sitemap'; index: true }
  | { action: 'not-found' };

/** Apex and www while the trust host is live: redirect moved reads, clean the sitemap. Null = leave as is. */
export function decideApexForTrust(url: URL, isRead: boolean): TrustDecision | null {
  const name = url.hostname.toLowerCase();
  if (!isRead || (name !== APEX && name !== `www.${APEX}`)) return null;
  if (url.pathname === '/sitemap.xml' && name === APEX) return { action: 'apex-sitemap', index: true };
  const clean = movedTo(url.pathname);
  return clean ? { action: 'redirect', location: trustUrl(clean, url.search), index: true } : null;
}

/** Requests that arrive on the trust host itself. `isFile` marks build assets and root static files. */
export function decideTrustHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): TrustDecision {
  const { pathname, search, origin } = url;
  // security.txt and every other .well-known file stay on vireek.com; they are never redirected.
  if (pathname.startsWith('/.well-known/')) return { action: 'not-found' };
  // A redirected write would silently become a GET, so writes are refused.
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: trustRobots(), index: true };
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: trustSitemap(), index: true };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  const bare = stripSlash(pathname);
  const internal = internalPathFor(bare);
  if (internal) {
    return bare === pathname
      ? { action: 'serve', noindex: false, assetPath: internal }
      : { action: 'redirect', location: `${origin}${bare}${search}`, index: true };
  }
  const clean = movedTo(bare);
  if (clean) return { action: 'redirect', location: `${origin}${clean}${search}`, index: true };
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return { action: 'redirect', location: `https://${APEX}${pathname}${search}`, index: true };
}
