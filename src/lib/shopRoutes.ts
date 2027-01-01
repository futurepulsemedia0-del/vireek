// src/lib/shopRoutes.ts
// Rules and content of shop.vireek.com. Pure and dependency-free (browser, Worker and tests).
// Nothing is sold here yet: while the catalog is incomplete every page is a 404 "not open yet" page.

import { SHOP_PAGE_FONT } from './shopStatusPage.ts';

export const SHOP_HOSTNAME = 'shop.vireek.com';
export const SHOP_ORIGIN = `https://${SHOP_HOSTNAME}`;

export interface ShopProduct {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** Shown exactly as written, currency and tax wording included. */
  readonly priceText: string;
  /** https page where the product is really ordered. This host takes no payment. */
  readonly orderUrl: string;
}

export interface ShopCatalog {
  /** e.g. "hardware", "merchandise". */
  readonly storeType: string;
  readonly title: string;
  readonly description: string;
  readonly orderLabel: string;
  readonly products: readonly ShopProduct[];
}

// TODO(owner): store type, page title, description, button label and real products.
export const SHOP_CATALOG: ShopCatalog = {
  storeType: '',
  title: '',
  description: '',
  orderLabel: '',
  products: [],
};

const filled = (v: string) => v.trim().length > 0;

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** All or nothing: one incomplete product keeps the whole shop closed. */
export function isCatalogReady(c: ShopCatalog): boolean {
  return (
    [c.storeType, c.title, c.description, c.orderLabel].every(filled) &&
    c.products.length > 0 &&
    new Set(c.products.map((p) => p.id)).size === c.products.length &&
    c.products.every((p) => [p.id, p.name, p.description, p.priceText].every(filled) && isHttps(p.orderUrl))
  );
}

const FILES: readonly string[] = [
  '/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/apple-touch-icon.png', '/.well-known/security.txt',
  SHOP_PAGE_FONT,
];

export type ShopDecision =
  | { action: 'home' }
  | { action: 'robots'; body: string }
  | { action: 'sitemap'; body: string }
  | { action: 'file'; path: string }
  | { action: 'not-found' };

export function decideShop(pathname: string, method: string, ready: boolean): ShopDecision {
  const notFound: ShopDecision = { action: 'not-found' };
  // Nothing on this host accepts writes, and writes are never redirected.
  if (method !== 'GET' && method !== 'HEAD') return notFound;
  // Crawlers must be able to fetch a page to see its noindex header, so nothing is disallowed.
  if (pathname === '/robots.txt') {
    const sitemap = ready ? `Sitemap: ${SHOP_ORIGIN}/sitemap.xml\n` : '';
    return { action: 'robots', body: `User-agent: *\nAllow: /\n${sitemap}` };
  }
  if (FILES.includes(pathname)) return { action: 'file', path: pathname };
  if (!ready) return notFound;
  if (pathname === '/') return { action: 'home' };
  if (pathname === '/sitemap.xml') {
    return {
      action: 'sitemap',
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SHOP_ORIGIN}/</loc></url>\n</urlset>\n`,
    };
  }
  return notFound;
}

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function shopCsp(nonce: string): string {
  return `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
}

/** A static page without scripts, cookies or forms. */
export function renderShopPage(c: ShopCatalog, nonce: string): string {
  const items = c.products
    .map(
      (p) => `<li><h2>${esc(p.name)}</h2><p>${esc(p.description)}</p><p><strong>${esc(p.priceText)}</strong></p>` +
        `<a href="${esc(p.orderUrl)}" rel="noopener">${esc(c.orderLabel)}<span class="sr"> — ${esc(p.name)}</span></a></li>`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
<link rel="canonical" href="${SHOP_ORIGIN}/">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${SHOP_ORIGIN}/">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style nonce="${nonce}">
:root{color-scheme:light dark}
body{margin:0 auto;max-width:60rem;padding:1.5rem;font:1rem/1.6 system-ui,sans-serif}
ul{list-style:none;padding:0;display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))}
li{border:1px solid;border-radius:.75rem;padding:1.25rem;overflow-wrap:anywhere}
a{display:inline-block;padding:.75rem 0}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
</style>
</head>
<body>
<main>
<h1>${esc(c.title)}</h1>
<p>${esc(c.description)}</p>
<ul>
${items}
</ul>
</main>
</body>
</html>
`;
}
