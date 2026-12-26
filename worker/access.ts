// worker/access.ts
// Verifies the Cloudflare Access JWT on the staff console host (defence in depth behind the edge policy).
// Fails closed: with ONE_ACCESS_TEAM_DOMAIN / ONE_ACCESS_AUD unset, the console is not served at all.

export interface AccessConfig {
  teamDomain: string; // e.g. "vireek.cloudflareaccess.com"
  aud: string; // Application Audience (AUD) tag of the Access application
}

export type AccessResult = 'ok' | 'not-configured' | 'denied';

type Jwk = JsonWebKey & { kid?: string };
type FetchCerts = (url: string) => Promise<{ keys: Jwk[] }>;

const CACHE_MS = 10 * 60_000;
const MIN_REFETCH_MS = 60_000; // an unknown kid cannot be used to hammer the certs endpoint
const SKEW_S = 60;
let cache: { domain: string; at: number; keys: Jwk[] } | null = null;

export function resetAccessCache(): void {
  cache = null;
}

export function readAccessConfig(env: { ONE_ACCESS_TEAM_DOMAIN?: string; ONE_ACCESS_AUD?: string }): AccessConfig | null {
  const teamDomain = (env.ONE_ACCESS_TEAM_DOMAIN ?? '').trim().replace(/^https:\/\//i, '').replace(/\/+$/, '').toLowerCase();
  const aud = (env.ONE_ACCESS_AUD ?? '').trim();
  // Only the Cloudflare-owned suffix: a typo must never make us trust keys from another domain.
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(teamDomain) || aud.length < 16) return null;
  return { teamDomain, aud };
}

function decode(part: string): ArrayBuffer {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer as ArrayBuffer;
}

const parseJson = (part: string) => JSON.parse(new TextDecoder().decode(decode(part))) as Record<string, unknown>;

const fetchCerts: FetchCerts = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`certs ${res.status}`);
  return (await res.json()) as { keys: Jwk[] };
};

async function findKey(domain: string, kid: string, now: number, load: FetchCerts): Promise<Jwk | null> {
  const fresh = cache && cache.domain === domain && now - cache.at < CACHE_MS;
  const hit = fresh ? cache!.keys.find((k) => k.kid === kid) : undefined;
  if (hit) return hit;
  if (fresh && now - cache!.at < MIN_REFETCH_MS) return null;
  const { keys } = await load(`https://${domain}/cdn-cgi/access/certs`);
  cache = { domain, at: now, keys: Array.isArray(keys) ? keys : [] };
  return cache.keys.find((k) => k.kid === kid) ?? null;
}

export async function verifyAccess(
  request: Request,
  env: { ONE_ACCESS_TEAM_DOMAIN?: string; ONE_ACCESS_AUD?: string },
  load: FetchCerts = fetchCerts,
  now: number = Date.now(),
): Promise<AccessResult> {
  const config = readAccessConfig(env);
  if (!config) return 'not-configured';
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) return 'denied';
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return 'denied';
    const header = parseJson(parts[0]);
    // The algorithm is pinned: "none" and HMAC confusion never reach verify().
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return 'denied';
    const claims = parseJson(parts[1]);
    const seconds = now / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== `https://${config.teamDomain}`) return 'denied';
    if (!audiences.includes(config.aud)) return 'denied';
    if (typeof claims.exp !== 'number' || claims.exp < seconds - SKEW_S) return 'denied';
    if (typeof claims.nbf === 'number' && claims.nbf > seconds + SKEW_S) return 'denied';
    const jwk = await findKey(config.teamDomain, header.kid, now, load);
    if (!jwk) return 'denied';
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]), signed);
    return valid ? 'ok' : 'denied';
  } catch {
    return 'denied';
  }
}
