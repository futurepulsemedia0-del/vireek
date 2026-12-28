// src/lib/academyRoutes.ts
// URL map and pure routing rules for academy.vireek.com. Dependency-free: browser, Worker and tests.
//
//   vireek.com/academy        ->  academy.vireek.com/   (public lessons)
//   vireek.com/academy?track=1 stays: saved progress needs the session that lives on vireek.com
//   vireek.com/academy/certificate stays too, so every certificate link issued earlier keeps working

export const ACADEMY_HOSTNAME = 'academy.vireek.com';
export const ACADEMY_URL = `https://${ACADEMY_HOSTNAME}/`;
export const ACADEMY_TRACK_PARAM = 'track';
const APEX = 'vireek.com';

const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

export const wantsTracking = (search: string): boolean => new URLSearchParams(search).has(ACADEMY_TRACK_PARAM);

/** Where a signed-in learner saves progress and earns the certificate. */
export function academyTrackUrl(lessonId?: string | null): string {
  const query = new URLSearchParams({ [ACADEMY_TRACK_PARAM]: '1' });
  if (lessonId) query.set('lesson', lessonId);
  return `https://${APEX}/academy?${query}`;
}

/** Drops the moved URL from the apex sitemap, so it never lists a redirect. */
export const stripAcademyFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) =>
    /<loc>\s*https:\/\/vireek\.com\/academy\/?\s*<\/loc>/.test(block) ? '' : block,
  );

export const academySitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${ACADEMY_URL}</loc></url>\n</urlset>\n`;

export type AcademyDecision =
  | { action: 'serve'; noindex: false; assetPath?: string }
  | { action: 'redirect'; location: string; index: true }
  | { action: 'robots'; body: string; index: true }
  | { action: 'sitemap'; body: string; index: true }
  | { action: 'apex-sitemap'; index: true }
  | { action: 'not-found' };

/** Apex and www while the academy host is live. Null = not an academy request. */
export function decideApexForAcademy(url: URL, isRead: boolean): AcademyDecision | null {
  const name = url.hostname.toLowerCase();
  if (!isRead || (name !== APEX && name !== `www.${APEX}`)) return null;
  if (url.pathname === '/sitemap.xml' && name === APEX) return { action: 'apex-sitemap', index: true };
  if (stripSlash(url.pathname) !== '/academy' || wantsTracking(url.search)) return null;
  return { action: 'redirect', location: `${ACADEMY_URL}${url.search}`, index: true };
}

/** Requests that arrive on the academy host. `isFile` marks build assets and root static files. */
export function decideAcademyHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): AcademyDecision {
  const { pathname, search, origin } = url;
  // Nothing here accepts writes (a redirected POST would become a GET); .well-known stays on vireek.com.
  if (!isRead || pathname.startsWith('/.well-known/')) return { action: 'not-found' };
  if (pathname === '/robots.txt') {
    return { action: 'robots', body: `User-agent: *\nAllow: /\nSitemap: ${ACADEMY_URL}sitemap.xml\n`, index: true };
  }
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: academySitemap(), index: true };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  const bare = stripSlash(pathname);
  const to = (location: string): AcademyDecision => ({ action: 'redirect', location, index: true });
  if (pathname === '/') {
    return wantsTracking(search) ? to(`https://${APEX}/academy${search}`) : { action: 'serve', noindex: false, assetPath: '/academy' };
  }
  if (bare === '/academy') return to(wantsTracking(search) ? `https://${APEX}/academy${search}` : `${origin}/${search}`);
  if (bare === '/certificate') return to(`https://${APEX}/academy/certificate${search}`);
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return to(`https://${APEX}${pathname}${search}`);
}

const TITLE = 'Vireek Academy — Free Video Training & Certification';
const DESCRIPTION =
  'Self-paced video lessons covering onboarding, the dashboard, and getting the most out of Sarah — with a completion certificate at the end.';

/** /academy is not prerendered, so the Worker gives the shell its own head. All values are constants. */
export function renderAcademyHead(html: string): string {
  const head = [
    `<title>${TITLE.replace('&', '&amp;')}</title>`,
    `<meta name="description" content="${DESCRIPTION}">`,
    `<link rel="canonical" href="${ACADEMY_URL}">`,
    `<meta property="og:title" content="${TITLE.replace('&', '&amp;')}">`,
    `<meta property="og:description" content="${DESCRIPTION}">`,
    `<meta property="og:url" content="${ACADEMY_URL}">`,
  ].join('');
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\b[^>]*\b(?:name="description"|property="og:(?:title|description|url)")[^>]*>/gi, '')
    .replace(/<link\b[^>]*\brel="canonical"[^>]*>/gi, '')
    .replace('</head>', () => `${head}</head>`);
}
