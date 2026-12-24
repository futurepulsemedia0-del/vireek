// src/lib/careersRoutes.ts
// URL map and pure routing rules for careers.vireek.com.
// Dependency-free: runs in the browser, in the Cloudflare Worker and under `node --test`.
//
//   vireek.com/careers          ->  careers.vireek.com/
//   vireek.com/careers/<slug>   ->  careers.vireek.com/jobs/<slug>
//
// Postings live under /jobs/ so a slug such as "login" or "privacy" can never shadow a real page.

export const CAREERS_HOSTNAME = 'careers.vireek.com';
export const CAREERS_ORIGIN_URL = `https://${CAREERS_HOSTNAME}`;
const APEX = 'vireek.com';

const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

/** Clean careers-host path for an old apex path, or null when the path did not move. */
export function careersCleanPath(pathname: string): string | null {
  const bare = stripSlash(pathname);
  if (bare === '/careers') return '/';
  const posting = /^\/careers\/([^/.]+)$/.exec(bare);
  return posting ? `/jobs/${posting[1]}` : null;
}

/** Internal route (also the prerendered file) behind a clean careers-host path, or null. */
export function careersInternalPath(pathname: string): string | null {
  if (pathname === '/') return '/careers';
  const posting = /^\/jobs\/([^/.]+)$/.exec(pathname);
  return posting ? `/careers/${posting[1]}` : null;
}

/** Absolute URL on the careers host. The root has no trailing slash before ? or #. */
export const careersUrl = (cleanPath: string, suffix = ''): string =>
  `${CAREERS_ORIGIN_URL}${cleanPath === '/' && !suffix ? '' : cleanPath}${suffix}`;

// The lookahead keeps longer names such as /careers-sitemap or /careers.json untouched.
const MOVED_URL_RE = /https:\/\/vireek\.com\/careers(?:\/([a-z0-9-]+))?(?![\w/-]|\.\w)/g;

/** Rewrites apex careers URLs (canonical, og:url, JSON-LD, sitemap <loc>) to the careers host. */
export const rewriteCareersUrls = (text: string): string =>
  text.replace(MOVED_URL_RE, (_all, slug: string | undefined) => careersUrl(slug ? `/jobs/${slug}` : '/'));

/** Drops moved URLs from the apex sitemap, so it never lists a redirect. */
export const stripCareersFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) => {
    const loc = /<loc>\s*https:\/\/vireek\.com([^<\s]*)\s*<\/loc>/.exec(block);
    return loc && careersCleanPath(loc[1]) ? '' : block;
  });

export const careersRobots = (): string =>
  `User-agent: *\nAllow: /\nSitemap: ${CAREERS_ORIGIN_URL}/sitemap.xml\n`;

export type CareersDecision =
  | { action: 'serve'; noindex: false; assetPath?: string }
  | { action: 'redirect'; location: string; index: true }
  | { action: 'robots'; body: string; index: true }
  | { action: 'careers-sitemap'; index: true }
  | { action: 'apex-sitemap'; index: true }
  | { action: 'not-found' };

/** Apex and www while the careers host is live. Null = not a careers request, leave as is. */
export function decideApexForCareers(url: URL, isRead: boolean): CareersDecision | null {
  const name = url.hostname.toLowerCase();
  if (!isRead || (name !== APEX && name !== `www.${APEX}`)) return null;
  if (url.pathname === '/sitemap.xml' && name === APEX) return { action: 'apex-sitemap', index: true };
  if (url.pathname === '/sitemap-careers.xml') {
    return { action: 'redirect', location: `${CAREERS_ORIGIN_URL}/sitemap.xml`, index: true };
  }
  const clean = careersCleanPath(url.pathname);
  return clean ? { action: 'redirect', location: careersUrl(clean, url.search), index: true } : null;
}

/** Requests that arrive on the careers host itself. `isFile` marks build assets and root static files. */
export function decideCareersHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): CareersDecision {
  const { pathname, search, origin } = url;
  // .well-known files stay on vireek.com and are never redirected.
  if (pathname.startsWith('/.well-known/')) return { action: 'not-found' };
  // Applications go straight to Supabase, so this host accepts no writes (a redirected POST becomes a GET).
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: careersRobots(), index: true };
  if (pathname === '/sitemap.xml') return { action: 'careers-sitemap', index: true };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  const bare = stripSlash(pathname);
  const here = (path: string): CareersDecision => ({ action: 'redirect', location: `${origin}${path}${search}`, index: true });
  const internal = careersInternalPath(bare);
  if (internal) return bare === pathname ? { action: 'serve', noindex: false, assetPath: internal } : here(bare);
  const clean = careersCleanPath(bare);
  if (clean) return here(clean);
  if (bare === '/jobs') return here('/');
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return { action: 'redirect', location: `https://${APEX}${pathname}${search}`, index: true };
}
