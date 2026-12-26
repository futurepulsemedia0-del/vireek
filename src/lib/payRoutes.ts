// Routing, addresses and response policy for pay.vireek.com, the host where a business's customers pay.
//
// Pure and dependency-free: the Cloudflare Worker (through hosts.ts) and the React router both import it,
// so a direct load and an in-app navigation always agree.
//
// Addresses on the pay host:  /  ·  /<token>  ·  /share/<token>  ·  /result
// Addresses they replace:        /pay/<token>  ·  /pay-share/<token>  ·  /pay-result  (on vireek.com)
//
// Links already sent by SMS and email use the old form and must keep working forever, so the old-to-new
// mapping below is permanent. Do not remove an entry.

export const PAY_HOSTNAME = 'pay.vireek.com';
export const PAY_ORIGIN_URL = `https://${PAY_HOSTNAME}`;

const APEX = 'vireek.com';
const APEX_URL = `https://${APEX}`;

// Real tokens are 64 hex characters. The wider range lets a link that an SMS app cut short still reach the
// pay page, which explains that the link is not valid. No page on vireek.com is a bare hex string this long.
const TOKEN = /^[a-f0-9]{16,128}$/i;
export const isPayToken = (value: string | undefined): boolean => !!value && TOKEN.test(value);

const stripSlash = (p: string): string => (p.length > 1 ? p.replace(/\/+$/, '') : p);

/** `/pay/<t>` -> `/<t>`, `/pay-share/<t>` -> `/share/<t>`, `/pay-result` -> `/result`. Null for any other path. */
export function cleanPayPath(pathname: string): string | null {
  const p = stripSlash(pathname);
  if (p === '/pay-result') return '/result';
  const [, prefix, token, extra] = p.split('/');
  if (extra !== undefined || !isPayToken(token)) return null;
  if (prefix === 'pay') return `/${token}`;
  if (prefix === 'pay-share') return `/share/${token}`;
  return null;
}

export type PayPage = 'home' | 'pay' | 'share' | 'result';

/** Which page a clean path on the pay host shows. Null when the path is not one of them. */
export function payPageFor(pathname: string): PayPage | null {
  if (pathname === '/') return 'home';
  if (pathname === '/result') return 'result';
  const [, first, second, extra] = pathname.split('/');
  if (second === undefined) return isPayToken(first) ? 'pay' : null;
  return first === 'share' && extra === undefined && isPayToken(second) ? 'share' : null;
}

/** Legal pages live on vireek.com. Someone who types them on the pay host is sent there. */
const APEX_LEGAL = new Set(['/privacy', '/terms', '/security']);
export const isPayLegalPath = (pathname: string): boolean => APEX_LEGAL.has(stripSlash(pathname));

/** True for every customer payment page, old or new form. Used to keep chat and analytics away from them. */
export function isPaymentPath(pathname: string): boolean {
  return cleanPayPath(pathname) !== null || /^\/pay(-share)?\//.test(pathname);
}

// ── Worker decisions ─────────────────────────────────────────────────────────────────────────────────

export type PayDecision =
  | { action: 'serve'; noindex: false }
  | { action: 'pay-page'; page: PayPage | 'not-found' }
  | { action: 'redirect'; location: string; index: true }
  | { action: 'robots'; body: string; index: true }
  | { action: 'sitemap'; body: string; index: true }
  | { action: 'not-found' };

export const payRobots = (): string =>
  // Crawlers may fetch every page so they can read the noindex header on payment links.
  `User-agent: *\nAllow: /\n\nSitemap: ${PAY_ORIGIN_URL}/sitemap.xml\n`;

export const paySitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${PAY_ORIGIN_URL}/</loc></url>\n</urlset>\n`;

/** Files under /.well-known that belong on the pay host. App-link files deliberately do not: the app must not claim pay links. */
const PAY_WELL_KNOWN = new Set(['/.well-known/apple-developer-merchantid-domain-association', '/.well-known/security.txt']);

const move = (location: string): PayDecision => ({ action: 'redirect', location, index: true });

/** A request that arrived on the pay host. `isFile` is true for assets and root static files. */
export function decidePayHost(url: URL, isRead: boolean, isFile: boolean): PayDecision {
  const { pathname, search } = url;
  if (pathname.startsWith('/.well-known/')) return PAY_WELL_KNOWN.has(pathname) ? { action: 'serve', noindex: false } : { action: 'not-found' };
  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots', body: payRobots(), index: true };
  if (pathname === '/sitemap.xml') return { action: 'sitemap', body: paySitemap(), index: true };
  // No service worker and no install manifest: a payment page is opened once, from a message.
  if (pathname === '/sw.js' || pathname.endsWith('.webmanifest') || /^\/(sitemap.*\.xml|llms.*\.txt)$/.test(pathname)) return { action: 'not-found' };

  const moved = cleanPayPath(pathname);
  if (moved) return move(`${PAY_ORIGIN_URL}${moved}${search}`);
  const bare = stripSlash(pathname);
  if (bare !== pathname && payPageFor(bare)) return move(`${PAY_ORIGIN_URL}${bare}${search}`);

  const page = payPageFor(pathname);
  if (page) return { action: 'pay-page', page };
  if (isPayLegalPath(pathname)) return move(`${APEX_URL}${bare}${search}`);
  if (isFile) return { action: 'serve', noindex: false };
  return { action: 'pay-page', page: 'not-found' };
}

/** A request on vireek.com (or www) for a page that moved to the pay host. POSTs are never redirected. */
export function decideApexForPay(url: URL, isRead: boolean): PayDecision | null {
  const host = url.hostname.toLowerCase();
  if ((host !== APEX && host !== `www.${APEX}`) || !isRead) return null;
  const moved = cleanPayPath(url.pathname);
  return moved ? move(`${PAY_ORIGIN_URL}${moved}${url.search}`) : null;
}

// ── Response policy ──────────────────────────────────────────────────────────────────────────────────

/**
 * Content-Security-Policy for payment pages: only our own code and Stripe's may run.
 * The inline-script hashes and the backend and error-reporting origins are read from the site-wide policy
 * in vercel.json, so they cannot drift apart from it.
 */
export function buildPayCsp(sitePolicy: string): string {
  const directive = (name: string): string[] => {
    const found = sitePolicy.split(';').map((d) => d.trim().split(/\s+/)).find((parts) => parts[0] === name);
    return found ? found.slice(1) : [];
  };
  const hashes = directive('script-src').filter((s) => s.startsWith("'sha256-"));
  const backends = directive('connect-src').filter((s) => /\.supabase\.co$|sentry\.io$|glitchtip\.com$/.test(s));
  return [
    "default-src 'self'",
    ["script-src 'self'", 'https://js.stripe.com', 'https://*.js.stripe.com', ...hashes].join(' '),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://*.stripe.com",
    "font-src 'self'",
    ["connect-src 'self'", 'https://api.stripe.com', ...backends].join(' '),
    'frame-src https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com',
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

interface PayMeta { title: string; description: string; canonical: string | null; index: boolean }

export function payMeta(page: PayPage | 'not-found'): PayMeta {
  if (page === 'home') {
    return {
      title: 'Vireek Pay — Pay your invoice',
      description: 'Customers of businesses that use Vireek pay their invoices here. Open the payment link your business sent you.',
      canonical: `${PAY_ORIGIN_URL}/`,
      index: true,
    };
  }
  if (page === 'not-found') return { title: 'Page not found — Vireek Pay', description: 'This page does not exist.', canonical: null, index: false };
  // Private pages: the preview a messaging app builds from these tags must not reveal who owes what.
  return { title: 'Secure payment — Vireek Pay', description: 'Open this link to view and pay your invoice.', canonical: null, index: false };
}

/** Replaces the marketing <head> of the built app shell with the head of a payment page. */
export function renderPayHead(html: string, page: PayPage | 'not-found'): string {
  const meta = payMeta(page);
  const tags = [
    `<title>${meta.title}</title>`,
    `<meta name="description" content="${meta.description}">`,
    `<meta name="robots" content="${meta.index ? 'index, follow' : 'noindex, nofollow'}">`,
    meta.canonical ? `<link rel="canonical" href="${meta.canonical}">` : '',
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Vireek Pay">',
    `<meta property="og:title" content="${meta.title}">`,
    `<meta property="og:description" content="${meta.description}">`,
    meta.canonical ? `<meta property="og:url" content="${meta.canonical}">` : '',
    `<meta property="og:image" content="${PAY_ORIGIN_URL}/web-app-manifest-512x512.png">`,
    '<meta name="twitter:card" content="summary">',
    '<meta name="referrer" content="no-referrer">',
  ].filter(Boolean).join('\n    ');

  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<meta\s[^>]*(?:name|property)=["'](?:description|robots|keywords|referrer|og:[^"']*|twitter:[^"']*|apple-mobile-web-app[^"']*|mobile-web-app-capable)["'][^>]*>/gi, '')
    .replace(/<link\s[^>]*rel=["'](?:canonical|manifest|alternate)["'][^>]*>/gi, '')
    .replace(/<\/head>/i, () => `    ${tags}\n  </head>`);
}
