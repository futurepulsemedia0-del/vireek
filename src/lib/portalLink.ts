// src/lib/portalLink.ts
const HOST = 'portal.vireek.com';
const TOKEN_PATH = /^\/(portal|track|quote|sign|invoice|review|reschedule|summary|emergency)\/[^/]+/;

/** Returns the in-host path for a pasted secure link, or null. Never returns another origin. */
export function securePortalPath(value: string, currentHost: string = window.location.hostname): string | null {
  const raw = value.trim();
  if (!raw) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : `https://${raw}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (url.hostname !== HOST && url.hostname !== currentHost) return null;
    return TOKEN_PATH.test(url.pathname) ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}
