// src/lib/marketplaceRoutes.ts
// URL map and pure routing rules for marketplace.vireek.com. Dependency-free: browser, Worker and tests.
// /marketplace used to belong to integrations.vireek.com; this host takes it over only while switched on.
// Integration detail pages stay where they are, so every listing keeps exactly one canonical URL.

export const MARKETPLACE_HOSTNAME = 'marketplace.vireek.com';
export const MARKETPLACE_URL = `https://${MARKETPLACE_HOSTNAME}/`;
const APEX = 'vireek.com';
const INTEGRATIONS = 'integrations.vireek.com';

const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') || '/' : p);

// Both former canonical addresses of the catalog. Look-alikes and sub-paths are left alone.
export const rewriteMarketplaceUrls = (text: string): string =>
  text.replace(/https:\/\/(?:integrations\.)?vireek\.com\/marketplace\/?(?![\w/-]|\.\w)/g, MARKETPLACE_URL);

export const stripMarketplaceFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) =>
    /<loc>\s*https:\/\/(?:integrations\.)?vireek\.com\/marketplace\/?\s*<\/loc>/.test(block) ? '' : block,
  );

export const marketplaceSitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${MARKETPLACE_URL}</loc></url>\n</urlset>\n`;

export type MarketplaceDecision =
  | { action: 'serve'; noindex: false; assetPath?: string }
  | { action: 'redirect'; location: string; index: true }
  | { action: 'robots'; body: string; index: true }
  | { action: 'sitemap'; body: string; index: true }
  | { action: 'apex-sitemap'; index: true }
  | { action: 'not-found' };

/** Apex, www and the integrations host while the marketplace host is live. Null = not a marketplace request. */
export function decideOldMarketplace(url: URL, isRead: boolean): MarketplaceDecision | null {
  const name = url.hostname.toLowerCase();
  const apex = name === APEX || name === `www.${APEX}`;
  if (!isRead || (!apex && name !== INTEGRATIONS)) return null;
  if (url.pathname === '/sitemap.xml' && name === APEX) return { action: 'apex-sitemap', index: true };
  if (stripSlash(url.pathname) !== '/marketplace') return null;
  return { action: 'redirect', location: `${MARKETPLACE_URL}${url.search}`, index: true };
}

/** Requests that arrive on the marketplace host. `isFile` marks build assets and root static files. */
export function decideMarketplaceHost(url: URL, isRead: boolean, isFile: (p: string) => boolean): MarketplaceDecision {
  const { pathname, search, origin } = url;
  // Submissions are by email, so nothing here accepts writes; .well-known stays on vireek.com.
  if (!isRead || pathname.startsWith('/.well-known/')) return { action: 'not-found' };
  if (pathname === '/robots.txt') {
    return { action: 'robots', body: `User-agent: *\nAllow: /\nSitemap: ${MARKETPLACE_URL}sitemap.xml\n`, index: true };
  }
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: marketplaceSitemap(), index: true };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };

  if (pathname === '/') return { action: 'serve', noindex: false, assetPath: '/marketplace' };
  const to = (location: string): MarketplaceDecision => ({ action: 'redirect', location, index: true });
  if (stripSlash(pathname) === '/marketplace') return to(`${origin}/${search}`);
  if (isFile(pathname)) return { action: 'serve', noindex: false };
  return to(`https://${APEX}${pathname}${search}`);
}
