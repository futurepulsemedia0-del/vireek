// HTML for the customer-page domain. Everything that comes from a customer is escaped here.

export interface PageHead {
  title: string;
  description: string;
  canonical: string;
  siteName: string;
  noindex: boolean;
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => ENTITIES[c]);

function headTags(head: PageHead, host: string): string {
  const e = escapeHtml;
  return [
    `<title>${e(head.title)}</title>`,
    `<meta name="vireek-sites-host" content="${e(host)}">`,
    `<meta name="description" content="${e(head.description)}">`,
    `<meta name="robots" content="${head.noindex ? 'noindex, nofollow' : 'index, follow'}">`,
    `<link rel="canonical" href="${e(head.canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${e(head.siteName)}">`,
    `<meta property="og:url" content="${e(head.canonical)}">`,
    `<meta property="og:title" content="${e(head.title)}">`,
    `<meta property="og:description" content="${e(head.description)}">`,
    `<meta name="twitter:card" content="summary">`,
  ].join('');
}

/** Removes the product's own SEO, feed, manifest and structured data from the built shell, then adds the page's. */
export function rewriteShell(html: string, head: PageHead, host: string): string {
  return (
    html
      .replace(/<title>[\s\S]*?<\/title>/i, '')
      .replace(
        /<meta\b[^>]*\bname="(?:description|robots|author|application-name|apple-mobile-web-app-title|apple-mobile-web-app-capable|mobile-web-app-capable|twitter:[^"]*)"[^>]*>/gi,
        '',
      )
      .replace(/<meta\b[^>]*\bproperty="og:[^"]*"[^>]*>/gi, '')
      .replace(/<link\b[^>]*\brel="(?:canonical|alternate|manifest)"[^>]*>/gi, '')
      .replace(/<script\b[^>]*type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/gi, '')
      // A function, so "$&" typed by a customer is not treated as a replacement pattern.
      .replace(/<\/head>/i, () => `${headTags(head, host)}</head>`)
  );
}

/** Small script-free page used for the domain root and for missing addresses. */
export function plainPage(heading: string, body: string, noindex: boolean, canonical?: string): string {
  const e = escapeHtml;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(heading)}</title><meta name="description" content="${e(body)}">${noindex ? '<meta name="robots" content="noindex, nofollow">' : ''}${canonical ? `<link rel="canonical" href="${e(canonical)}">` : ''}<link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;font:16px/1.6 system-ui,sans-serif;background:#faf9f5;color:#141413}main{max-width:32rem;text-align:center}h1{font-size:1.25rem}a{color:inherit;margin:0 8px}@media(prefers-color-scheme:dark){body{background:#141413;color:#faf9f5}}</style></head><body><main><h1>${e(heading)}</h1><p>${e(body)}</p><p><a href="https://vireek.com/">vireek.com</a><a href="https://vireek.com/contact">Report a page</a></p></main></body></html>`;
}
