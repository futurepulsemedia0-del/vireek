// src/lib/communityRoutes.ts
// URL map and pure routing rules for community.vireek.com.
// Dependency-free: runs in the browser, in a Cloudflare Worker and under `node --test`.

export const COMMUNITY_HOSTNAME = 'community.vireek.com';
export const COMMUNITY_ORIGIN = `https://${COMMUNITY_HOSTNAME}`;
const APEX = 'vireek.com';
const APP = `app.${APEX}`;

const TITLE = 'Community — Vireek';
const DESCRIPTION =
  'Join other home service business owners running Vireek to trade setup tips, dispatch workflows, and what actually works.';

/** Sign-in screens that must work on this origin (the session is stored per origin). */
const AUTH_PATHS: readonly string[] = [
  '/login', '/forgot-password', '/reset-password', '/sso-login', '/verify-email', '/mfa', '/legal/accept',
  '/offline', '/maintenance', '/error',
];
/** Signed-in product areas: they leave to the app host when it is live. */
const APP_AREAS: readonly string[] = ['/dashboard', '/staff', '/onboarding', '/signup', '/tech'];
const THREAD_ID = /^[0-9a-f-]{8,64}$/i;

const strip = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);
const under = (p: string, base: string): boolean => p === base || p.startsWith(`${base}/`);
const isApexName = (name: string): boolean => name === APEX || name === `www.${APEX}`;
const threadOf = (path: string, base: string): string | null => {
  const id = path.startsWith(`${base}/`) ? path.slice(base.length + 1) : '';
  return THREAD_ID.test(id) ? id : null;
};

/** Old or internal path -> clean path on the community host. null = not a forum path. */
function cleanPath(path: string): string | null {
  if (path === '/community') return '/';
  if (path === '/dashboard' || path === '/dashboard/community') return '/forum';
  const id = threadOf(path, '/dashboard/community');
  return id ? `/forum/${id}` : null;
}

export type CommunityDecision =
  | { action: 'redirect'; location: string; canBePermanent?: boolean }
  | { action: 'community-page'; indexable: boolean }
  | { action: 'serve'; noindex: boolean }
  | { action: 'robots'; body: string }
  | { action: 'sitemap'; body: string }
  | { action: 'not-found' };

export const communityRobots = (): string => `User-agent: *\nAllow: /\nSitemap: ${COMMUNITY_ORIGIN}/sitemap.xml\n`;
export const communitySitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${COMMUNITY_ORIGIN}/</loc></url>\n</urlset>\n`;

/** Apex and www while the community host is live: only the exact public page moves. */
export function decideApexForCommunity(url: URL, isRead: boolean): CommunityDecision | null {
  if (!isRead || !isApexName(url.hostname.toLowerCase()) || strip(url.pathname) !== '/community') return null;
  return { action: 'redirect', location: `${COMMUNITY_ORIGIN}/${url.search}`, canBePermanent: true };
}

/** Requests that arrive on the community host itself. */
export function decideCommunityHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): CommunityDecision {
  const { pathname, search, origin } = url;
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: communityRobots() };
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: communitySitemap() };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt' ? { action: 'serve', noindex: true } : { action: 'not-found' };
  }
  const path = strip(pathname);
  const clean = cleanPath(path) ?? (path !== pathname ? path : null);
  if (clean) return { action: 'redirect', location: `${origin}${clean}${search}`, canBePermanent: path === '/community' };
  if (path === '/') return { action: 'community-page', indexable: true };
  if (path === '/forum' || threadOf(path, '/forum') || AUTH_PATHS.includes(path)) {
    return { action: 'community-page', indexable: false };
  }
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return { action: 'redirect', location: `https://${APEX}${pathname}${search}` };
}

export type CommunityClientTarget =
  | { kind: 'pass' }
  | { kind: 'home' }
  | { kind: 'forum' }
  | { kind: 'thread' }
  | { kind: 'navigate'; to: string }
  | { kind: 'leave'; to: string };

/** In-app navigation counterpart (the Worker never sees it). `suffix` = search + hash. */
export function communityClientTarget(
  hostname: string,
  pathname: string,
  suffix: string,
  enabled: { has(id: 'community' | 'app'): boolean },
): CommunityClientTarget {
  const name = hostname.toLowerCase();
  if (!enabled.has('community')) return { kind: 'pass' };
  const path = strip(pathname);
  if (name !== COMMUNITY_HOSTNAME) {
    // Preview deployments and localhost are never moved.
    return path === '/community' && (isApexName(name) || name === APP)
      ? { kind: 'leave', to: `${COMMUNITY_ORIGIN}/${suffix}` }
      : { kind: 'pass' };
  }
  if (path === '/') return { kind: 'home' };
  if (path === '/forum') return { kind: 'forum' };
  if (threadOf(path, '/forum')) return { kind: 'thread' };
  // The suffix is kept: an OAuth or magic-link return carries its result there.
  const clean = cleanPath(path);
  if (clean) return { kind: 'navigate', to: `${clean}${suffix}` };
  if (AUTH_PATHS.includes(path)) return { kind: 'pass' };
  const toApp = enabled.has('app') && APP_AREAS.some((a) => under(path, a));
  return { kind: 'leave', to: `https://${toApp ? APP : APEX}${pathname}${suffix}` };
}

/** Head of a page served by the Worker on this host. Only the root is indexable. */
export function renderCommunityHead(html: string, indexable: boolean): string {
  const tags = [
    `<title>${TITLE}</title>`,
    `<meta name="description" content="${DESCRIPTION}">`,
    ...(indexable
      ? [
          `<link rel="canonical" href="${COMMUNITY_ORIGIN}/">`,
          `<meta property="og:type" content="website">`,
          `<meta property="og:url" content="${COMMUNITY_ORIGIN}/">`,
          `<meta property="og:title" content="${TITLE}">`,
          `<meta property="og:description" content="${DESCRIPTION}">`,
        ]
      : [`<meta name="robots" content="noindex, nofollow">`]),
  ].join('');
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>/gi, '')
    .replace(/<meta\b[^>]*\b(?:name="(?:description|robots)"|property="og:(?:type|url|title|description)")[^>]*>/gi, '')
    .replace(/<\/head>/i, () => `${tags}</head>`);
}
