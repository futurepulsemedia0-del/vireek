// src/lib/investorsRoutes.ts
// Rules of investors.vireek.com. Pure: runs in the browser, in the Worker and in tests.
// The text is the existing /investors page (./infoPages.ts). No figures are added here.
import { INFO_PAGES, type InfoPageContent } from './infoPages.ts';

export const INVESTORS_HOSTNAME = 'investors.vireek.com';
export const INVESTORS_ORIGIN = `https://${INVESTORS_HOSTNAME}`;
export const INVESTORS_PATH = '/investors';

export interface InvestorsApproval {
  /** Date the owner approved the page for this host, YYYY-MM-DD. */
  readonly approvedOn: string;
  /** Legal notice reviewed by counsel, shown under the page. */
  readonly legalNotice: string;
}

// The notice is a draft, not reviewed by counsel. TODO(owner): read it, then set approvedOn.
// While approvedOn is empty, the host is closed and vireek.com/investors stays.
export const INVESTORS_APPROVAL: InvestorsApproval = {
  approvedOn: '',
  legalNotice:
    'This page is for general information only. It is not an offer to sell, or a solicitation of an offer to buy, ' +
    'any security or other financial instrument, and it is not investment, legal or tax advice. Do not rely on it ' +
    'to make an investment decision. Any offer would be made only through definitive written documents and only ' +
    'where the law permits. Statements about what we are building describe current intentions and may change.',
};

export const investorsPage = (): InfoPageContent | undefined => INFO_PAGES.find((p) => p.path === INVESTORS_PATH);

export const isInvestorsReady = (a: InvestorsApproval): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(a.approvedOn) && a.legalNotice.trim().length > 0 && investorsPage() !== undefined;

const isApex = (hostname: string) => hostname === 'vireek.com' || hostname === 'www.vireek.com';
const isOldPath = (pathname: string) => pathname === INVESTORS_PATH || pathname === `${INVESTORS_PATH}/`;

/** New address of the apex page, or null. Reads on the public hosts only; preview and localhost never move. */
export function investorsRedirect(url: URL, method: string, ready: boolean): string | null {
  if (!ready || (method !== 'GET' && method !== 'HEAD')) return null;
  return isApex(url.hostname) && isOldPath(url.pathname) ? `${INVESTORS_ORIGIN}/${url.search}` : null;
}

export const stripInvestorsFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) =>
    /<loc>\s*https:\/\/vireek\.com\/investors\/?\s*<\/loc>/.test(block) ? '' : block,
  );

const FILES: readonly string[] = [
  '/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/apple-touch-icon.png', '/.well-known/security.txt',
  '/brand/investors-og.png',
];

export type InvestorsDecision =
  | { action: 'home' }
  | { action: 'robots'; body: string }
  | { action: 'sitemap'; body: string }
  | { action: 'file'; path: string }
  | { action: 'not-found' };

export function decideInvestors(pathname: string, method: string, ready: boolean): InvestorsDecision {
  const notFound: InvestorsDecision = { action: 'not-found' };
  if (method !== 'GET' && method !== 'HEAD') return notFound;
  if (pathname === '/robots.txt') {
    const sitemap = ready ? `Sitemap: ${INVESTORS_ORIGIN}/sitemap.xml\n` : '';
    return { action: 'robots', body: `User-agent: *\nAllow: /\n${sitemap}` };
  }
  if (FILES.includes(pathname)) return { action: 'file', path: pathname };
  if (!ready) return notFound;
  if (pathname === '/') return { action: 'home' };
  if (pathname === '/sitemap.xml') {
    return {
      action: 'sitemap',
      body: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${INVESTORS_ORIGIN}/</loc></url>\n</urlset>\n`,
    };
  }
  return notFound;
}

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const investorsCsp = (nonce: string): string =>
  `default-src 'none'; style-src 'nonce-${nonce}'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;

/** A static page without scripts, cookies or forms. */
export function renderInvestorsPage(page: InfoPageContent, a: InvestorsApproval, nonce: string): string {
  const title = esc(`${page.title} | Vireek`);
  const description = esc(page.description);
  const sections = page.sections.map(([h, b]) => `<section><h2>${esc(h)}</h2><p>${esc(b)}</p></section>`).join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${INVESTORS_ORIGIN}/">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${INVESTORS_ORIGIN}/">
<meta property="og:image" content="${INVESTORS_ORIGIN}/brand/investors-og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${title}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style nonce="${nonce}">
:root{color-scheme:light dark}
body{margin:0 auto;max-width:44rem;padding:2rem 1.5rem;font:1rem/1.65 system-ui,sans-serif;overflow-wrap:anywhere}
section{margin-top:2.5rem}
.cta{display:inline-block;margin-top:2.5rem;padding:.75rem 1.5rem;border:1px solid;border-radius:.5rem;color:inherit}
footer{margin-top:3rem;font-size:.875rem}
footer a{display:inline-block;margin-right:1rem;padding:.5rem 0;color:inherit}
</style>
</head>
<body>
<header><a href="https://vireek.com/">Vireek</a></header>
<main>
<p>${esc(page.eyebrow)}</p>
<h1>${esc(page.title)}</h1>
<p>${description}</p>
${sections}
<a class="cta" href="${esc(page.cta.href)}">${esc(page.cta.label)}</a>
</main>
<footer>
<p>${esc(a.legalNotice)}</p>
<a href="https://vireek.com/privacy">Privacy</a><a href="https://vireek.com/terms">Terms</a>
</footer>
</body>
</html>
`;
}
