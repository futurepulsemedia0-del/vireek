// src/lib/apiRoutes.ts
// Rules for api.vireek.com: the branded address of the public REST API (supabase/functions/api-v1).
// A front door only. Keys, scopes, per-key limits and quotas stay in the edge function and the database.
// Pure and dependency-free: runs in the browser, in a Cloudflare Worker and under `node --test`.
import { parseEnabledHosts } from './hosts.ts';

export const API_HOSTNAME = 'api.vireek.com';
export const API_ORIGIN = `https://${API_HOSTNAME}`;
/** Customer-facing base URL. "/v1" maps to the api-v1 function and never changes once published. */
export const API_PUBLIC_BASE = `${API_ORIGIN}/v1`;

/** The new base URL while "api" is listed in the enabled hosts, otherwise null (keep the old address). */
export function publicApiBase(rawHosts: string | null | undefined): string | null {
  return parseEnabledHosts(rawHosts).has('api') ? API_PUBLIC_BASE : null;
}

/** Browser origins that may read responses. Exact matches only. Server-to-server callers are unaffected. */
const FIXED_ORIGINS: readonly string[] = [
  'https://vireek.com',
  'https://www.vireek.com',
  'https://app.vireek.com',
  'https://platform.vireek.com',
  'https://sandbox.vireek.com',
];

/** Extra origins come from API_ALLOWED_ORIGINS. "*", paths and plain http (except localhost) are ignored. */
export function allowedOrigin(origin: string | null, extra: string | null | undefined): string | null {
  if (!origin) return null;
  if (FIXED_ORIGINS.includes(origin)) return origin;
  const listed = (extra ?? '').split(',').map((s) => s.trim());
  if (!listed.includes(origin)) return null;
  return /^(https:\/\/[a-z0-9.-]+|http:\/\/(localhost|127\.0\.0\.1))(:\d+)?$/i.test(origin) ? origin : null;
}

export type ApiDecision =
  | { action: 'proxy'; functionPath: string }
  | { action: 'preflight' }
  | { action: 'index' }
  | { action: 'spec' }
  | { action: 'file' }
  | { action: 'robots'; body: string }
  | { action: 'method-not-allowed'; allow: string }
  | { action: 'not-found' };

const STATIC: ReadonlySet<string> = new Set(['/favicon.ico', '/favicon.svg', '/favicon-96x96.png', '/.well-known/security.txt']);
/** Only plain segments are forwarded: no encoded slashes, dots or anything a backend might re-interpret. */
const V1_RE = /^\/v1((?:\/[A-Za-z0-9_-]+){0,4})$/;

export function decideApi(pathname: string, method: string): ApiDecision {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname;
  const isRead = method === 'GET' || method === 'HEAD';

  const v1 = V1_RE.exec(path);
  if (v1) {
    if (method === 'OPTIONS') return { action: 'preflight' };
    // Same as the function itself: GET only. Writes are answered here and never redirected.
    return method === 'GET'
      ? { action: 'proxy', functionPath: `/api-v1${v1[1]}` }
      : { action: 'method-not-allowed', allow: 'GET, OPTIONS' };
  }
  const known = path === '/' || path === '/robots.txt' || path === '/openapi.json' || STATIC.has(path);
  if (!known) return { action: 'not-found' };
  if (method === 'OPTIONS' && path === '/openapi.json') return { action: 'preflight' };
  if (!isRead) return { action: 'method-not-allowed', allow: 'GET, HEAD' };
  if (path === '/') return { action: 'index' };
  if (path === '/openapi.json') return { action: 'spec' };
  // Crawlers may fetch, so that they see the noindex header.
  return STATIC.has(path) ? { action: 'file' } : { action: 'robots', body: 'User-agent: *\nAllow: /\n' };
}
