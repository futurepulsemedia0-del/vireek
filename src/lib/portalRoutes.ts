// src/lib/portalRoutes.ts
// Routing rules of portal.vireek.com: the token-link pages a business's customers open.
// Pure and dependency-free: runs in the browser, in the Cloudflare Worker and under tests.

export const PORTAL_HOSTNAME = 'portal.vireek.com';
export const PORTAL_ORIGIN = `https://${PORTAL_HOSTNAME}`;

/** Hosts that already received customer links; their old addresses move to the portal host. */
export const PORTAL_LEGACY_HOSTS: readonly string[] = ['vireek.com', 'www.vireek.com', 'app.vireek.com'];

/** Moved by the Worker. /track is left out on purpose: an installed PWA must stay on its own origin. */
const MOVED_PATH = /^\/(?:portal|quote|sign|invoice|review)\/[^/]/i;
/** Every path that carries a secret token. reschedule/summary/emergency are served here, never moved. */
const TOKEN_PATH = /^\/(?:portal|track|quote|sign|invoice|review|reschedule|summary|emergency)\/[^/]/i;
const PAGE_PATH = /^\/(?:portal|track|quote|sign|invoice|review|reschedule|summary|emergency)(?:\/|$)/i;
const TOKEN_IN_TEXT = /\/(portal|track|quote|sign|invoice|review|reschedule|summary|emergency)\/[^/?#\s"']+/gi;

const ASSET_DIRS = /^\/(?:assets|fonts|icons|brand|images|audio|copy)\//;
const ROOT_FILE = /^\/[^/]+\.(?:js|css|map|png|jpe?g|webp|avif|gif|svg|ico|woff2?|json|webmanifest|txt)$/i;

export const isPortalTokenPath = (pathname: string): boolean => TOKEN_PATH.test(pathname);
export const isMovedPortalPath = (pathname: string): boolean => MOVED_PATH.test(pathname);
export const isTrackPath = (pathname: string): boolean => /^\/track(?:\/|$)/i.test(pathname);
export const isVireekHostname = (hostname: string): boolean => /(?:^|\.)vireek\.com$/i.test(hostname);

/** For logs and error reports: "/portal/abc/history" -> "/portal/[redacted]/history". */
export const redactPortalTokens = (text: string): string => text.replace(TOKEN_IN_TEXT, '/$1/[redacted]');

export type PortalDecision =
  | { action: 'pass' }
  /** movable = a legacy address; only these may ever become permanent. */
  | { action: 'redirect'; location: string; movable: boolean }
  | { action: 'shell'; isRoot: boolean }
  | { action: 'file' }
  | { action: 'robots' }
  | { action: 'not-found' };

/** Call only while the portal host is enabled. */
export function decidePortal(url: URL, method: string): PortalDecision {
  const host = url.hostname.toLowerCase();
  const { pathname, search } = url;
  const isRead = method === 'GET' || method === 'HEAD';

  if (host !== PORTAL_HOSTNAME) {
    // Writes are never redirected: a redirected POST silently becomes a GET.
    return isRead && PORTAL_LEGACY_HOSTS.includes(host) && isMovedPortalPath(pathname)
      ? { action: 'redirect', location: `${PORTAL_ORIGIN}${pathname}${search}`, movable: true }
      : { action: 'pass' };
  }

  if (!isRead) return { action: 'not-found' };
  if (pathname === '/robots.txt') return { action: 'robots' };
  if (pathname.startsWith('/.well-known/')) {
    return pathname === '/.well-known/security.txt' ? { action: 'file' } : { action: 'not-found' };
  }
  // Every page here is private, so there is nothing to list in a sitemap.
  if (/^\/sitemap[\w-]*\.xml$/i.test(pathname)) return { action: 'not-found' };
  if (ASSET_DIRS.test(pathname) || ROOT_FILE.test(pathname) || pathname === '/offline.html') return { action: 'file' };
  if (pathname === '/' || PAGE_PATH.test(pathname)) return { action: 'shell', isRoot: pathname === '/' };
  return { action: 'redirect', location: `https://vireek.com${pathname}${search}`, movable: false };
}

/**
 * In-app navigation and /track links on a legacy host. Returns the portal address, or null to stay.
 * An installed home-screen app never leaves its origin: that would break its scope and its push subscription.
 */
export function portalClientTarget(
  location: { pathname: string; search: string; hash: string },
  state: { standalone: boolean; rememberedJob: string | null },
): string | null {
  const { pathname, search, hash } = location;
  if (isMovedPortalPath(pathname)) return `${PORTAL_ORIGIN}${pathname}${search}${hash}`;
  if (!isTrackPath(pathname)) return null;
  if (state.standalone || new URLSearchParams(search).get('source') === 'pwa') return null;
  // The new origin cannot read what this one remembered, so carry the followed visit across in the path.
  if (/^\/track\/?$/i.test(pathname) && state.rememberedJob) {
    return `${PORTAL_ORIGIN}/track/${state.rememberedJob}${search}${hash}`;
  }
  return `${PORTAL_ORIGIN}${pathname}${search}${hash}`;
}
