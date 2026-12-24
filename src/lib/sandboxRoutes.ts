// src/lib/sandboxRoutes.ts
// Routing and key rules for sandbox.vireek.com. Pure: shared by the Worker, the SPA and the tests.
import { APP_HOST, PUBLIC_HOST, WWW_HOST, type OptionalHostId } from './hosts.ts';

export const SANDBOX_HOST = `sandbox.${PUBLIC_HOST}`;
export const SANDBOX_ORIGIN = `https://${SANDBOX_HOST}`;
/** Route (and prerendered file) of the page on the public host. */
export const SANDBOX_PAGE_PATH = '/sandbox';

const MOVING_HOSTS: readonly string[] = [PUBLIC_HOST, WWW_HOST, APP_HOST];
// Static shells the service worker precaches, and the app's own error screens.
const SHELL_FILES: readonly string[] = ['/index.html', '/offline', '/offline.html', '/maintenance', '/error'];

const trim = (p: string): string => p.replace(/\/+$/, '') || '/';

/** Test keys only ever receive synthetic data (see api-v1). Anything else is refused on the sandbox host. */
export const isTestKey = (key: string): boolean => key.trim().startsWith('vrk_test_');

export const isSandboxHost = (hostname: string, enabled: ReadonlySet<OptionalHostId>): boolean =>
  enabled.has('sandbox') && hostname.toLowerCase() === SANDBOX_HOST;

export const sandboxCanonical = (enabled: ReadonlySet<OptionalHostId>): string =>
  enabled.has('sandbox') ? SANDBOX_ORIGIN : `https://${PUBLIC_HOST}${SANDBOX_PAGE_PATH}`;

export type SandboxDecision =
  | { action: 'pass' }
  | { action: 'redirect'; location: string }
  | { action: 'page' }
  | { action: 'file' }
  | { action: 'robots' }
  | { action: 'sitemap' }
  | { action: 'not-found' };

/** `isFile` marks build assets and root static files. */
export function decideSandbox(
  url: URL,
  method: string,
  enabled: ReadonlySet<OptionalHostId>,
  isFile: (path: string) => boolean,
): SandboxDecision {
  if (!enabled.has('sandbox')) return { action: 'pass' };
  const host = url.hostname.toLowerCase();
  const isRead = method === 'GET' || method === 'HEAD';
  const { pathname, search, origin } = url;
  const bare = trim(pathname);

  if (host !== SANDBOX_HOST) {
    // Writes are never redirected.
    if (isRead && MOVING_HOSTS.includes(host) && bare === SANDBOX_PAGE_PATH) {
      return { action: 'redirect', location: `${SANDBOX_ORIGIN}${search ? `/${search}` : ''}` };
    }
    return { action: 'pass' };
  }

  if (!isRead) return { action: 'not-found' };
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt' ? { action: 'file' } : { action: 'not-found' };
  }
  if (pathname === '/robots.txt') return { action: 'robots' };
  if (pathname === '/sitemap.xml') return { action: 'sitemap' };
  if (/^\/sitemap[\w-]*\.xml$/.test(pathname)) return { action: 'not-found' };
  if (pathname === '/') return { action: 'page' };
  if (bare === SANDBOX_PAGE_PATH) return { action: 'redirect', location: `${origin}/${search}` };
  if (SHELL_FILES.includes(pathname) || isFile(pathname)) return { action: 'file' };
  return { action: 'redirect', location: `https://${PUBLIC_HOST}${pathname}${search}` };
}

export type SandboxClientTarget =
  | { kind: 'stay' }
  | { kind: 'leave'; to: string }
  | { kind: 'navigate'; to: string }
  | { kind: 'page' };

/** The same rules for in-app navigation, which never reaches the Worker. */
export function sandboxClientTarget(
  hostname: string,
  pathname: string,
  suffix: string,
  enabled: ReadonlySet<OptionalHostId>,
): SandboxClientTarget {
  if (!enabled.has('sandbox')) return { kind: 'stay' };
  const host = hostname.toLowerCase();
  const bare = trim(pathname);
  if (host !== SANDBOX_HOST) {
    const moves = bare === SANDBOX_PAGE_PATH && (MOVING_HOSTS.includes(host) || host === `platform.${PUBLIC_HOST}`);
    return moves ? { kind: 'leave', to: `${SANDBOX_ORIGIN}${suffix ? `/${suffix}` : ''}` } : { kind: 'stay' };
  }
  if (bare === '/') return { kind: 'page' };
  if (bare === SANDBOX_PAGE_PATH) return { kind: 'navigate', to: `/${suffix}` };
  if (SHELL_FILES.includes(bare)) return { kind: 'stay' };
  return { kind: 'leave', to: `https://${PUBLIC_HOST}${pathname}${suffix}` };
}

const MOVED_URL_RE = /https:\/\/vireek\.com\/sandbox(?![\w/-]|\.\w)/g;
export const rewriteSandboxUrls = (text: string): string => text.replace(MOVED_URL_RE, SANDBOX_ORIGIN);

export const stripSandboxFromSitemap = (xml: string): string =>
  xml.replace(/\s*<url>(?:(?!<\/url>)[\s\S])*?<\/url>/g, (block) =>
    /<loc>\s*https:\/\/vireek\.com\/sandbox\/?\s*<\/loc>/.test(block) ? '' : block,
  );

export const sandboxRobots = (): string => `User-agent: *\nAllow: /\nSitemap: ${SANDBOX_ORIGIN}/sitemap.xml\n`;

export const sandboxSitemap = (): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${SANDBOX_ORIGIN}</loc></url>\n</urlset>\n`;
