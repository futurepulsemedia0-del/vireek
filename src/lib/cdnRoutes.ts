// src/lib/cdnRoutes.ts
// Rules for cdn.vireek.com: the address of the scripts customers paste into their own sites.
// The same hostname is also the public R2 bucket (src/lib/assetUrl.ts), so the Worker answers only the
// paths listed here and hands every other request to the origin untouched.
// Pure and dependency-free: runs in the browser, in a Cloudflare Worker and under `node --test`.

export const CDN_HOSTNAME = 'cdn.vireek.com';
export const CDN_ORIGIN = `https://${CDN_HOSTNAME}`;

/** Loaders without a version in their file name. On the CDN new snippets get them under /v1/. */
export type CdnLoader = '/chat-widget.js' | '/website-widgets.js' | '/dni.js';
const LOADERS: readonly CdnLoader[] = ['/chat-widget.js', '/website-widgets.js', '/dni.js'];

/** Not immutable: these URLs are installed on customer sites and must pick up fixes. */
export const CDN_LOADER_CACHE = 'public, max-age=300, stale-while-revalidate=86400';

interface CdnFile {
  readonly assetPath: string;
  /** null keeps whatever vercel.json says for assetPath (badge.v1.js is immutable and may carry SRI). */
  readonly cache: string | null;
}

const FILES: ReadonlyMap<string, CdnFile> = new Map<string, CdnFile>([
  ...LOADERS.flatMap((path): [string, CdnFile][] => [
    [path, { assetPath: path, cache: CDN_LOADER_CACHE }],
    [`/v1${path}`, { assetPath: path, cache: CDN_LOADER_CACHE }],
  ]),
  ['/embed/badge.v1.js', { assetPath: '/embed/badge.v1.js', cache: null }],
  ['/embed/analytics.html', { assetPath: '/embed/analytics.html', cache: CDN_LOADER_CACHE }],
  ['/embed/analytics.js', { assetPath: '/embed/analytics.js', cache: CDN_LOADER_CACHE }],
  ['/embed/analytics.css', { assetPath: '/embed/analytics.css', cache: CDN_LOADER_CACHE }],
]);

/** badge.v1.js calls /badge-api/render on the origin it was loaded from. */
const PROXIED: ReadonlySet<string> = new Set(['/badge-api/render', '/badge-api/verify']);

export type CdnDecision =
  | { action: 'file'; assetPath: string; cache: string | null }
  | { action: 'proxy' }
  | { action: 'robots'; body: string }
  | { action: 'method-not-allowed'; allow: string }
  | { action: 'origin' };

export function decideCdn(pathname: string, method: string): CdnDecision {
  const isRead = method === 'GET' || method === 'HEAD';
  if (PROXIED.has(pathname)) {
    return isRead || method === 'OPTIONS' ? { action: 'proxy' } : { action: 'method-not-allowed', allow: 'GET, HEAD, OPTIONS' };
  }
  const file = FILES.get(pathname);
  if (!file && pathname !== '/robots.txt') return { action: 'origin' };
  if (!isRead) return { action: 'method-not-allowed', allow: 'GET, HEAD' };
  // Crawlers render customer pages, so they must be able to fetch the scripts.
  return file ? { action: 'file', ...file } : { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
}

/** `src` of a loader for a snippet: versioned on the CDN, the old address everywhere else. */
export function loaderUrl(origin: string, loader: CdnLoader): string {
  const base = origin.replace(/\/+$/, '');
  return base === CDN_ORIGIN ? `${base}/v1${loader}` : `${base}${loader}`;
}

/** Origin for new install snippets. Previews and localhost keep their own origin. */
export function scriptOriginFor(currentOrigin: string, hostname: string, cdnEnabled: boolean, native: boolean): string {
  if (!cdnEnabled) return currentOrigin;
  const production = ['vireek.com', 'www.vireek.com', 'app.vireek.com'].includes(hostname.toLowerCase());
  return native || production ? CDN_ORIGIN : currentOrigin;
}
