// worker/staging-access.ts
// Verifies the Cloudflare Access token inside the Worker, so a missing or mis-scoped Access policy
// cannot expose staging. Fails closed on every problem.

export interface AccessConfig {
  /** <team>.cloudflareaccess.com */
  teamDomain: string;
  /** Application Audience (AUD) tag of the Access application. */
  audience: string;
}

type Jwk = JsonWebKey & { kid?: string };
type KeyLoader = (teamDomain: string) => Promise<Jwk[]>;

const CACHE_MS = 10 * 60_000;
let cache: { team: string; at: number; keys: Jwk[] } | null = null;

const loadKeys: KeyLoader = async (team) => {
  if (cache && cache.team === team && Date.now() - cache.at < CACHE_MS) return cache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('access certs unavailable');
  const { keys } = (await res.json()) as { keys: Jwk[] };
  cache = { team, at: Date.now(), keys };
  return keys;
};

const fromBase64Url = (value: string) =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (part: string) => JSON.parse(new TextDecoder().decode(fromBase64Url(part)));

export async function verifyAccess(
  request: Request,
  config: AccessConfig,
  keys: KeyLoader = loadKeys,
  now: number = Date.now(),
): Promise<boolean> {
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(config.teamDomain) || !config.audience) return false;
  const [head, body, signature, extra] = (request.headers.get('cf-access-jwt-assertion') ?? '').split('.');
  if (!head || !body || !signature || extra !== undefined) return false;
  try {
    const header = json(head) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return false;
    const claims = json(body) as { aud?: string | string[]; iss?: string; exp?: number; nbf?: number };
    const seconds = now / 1000;
    if (claims.iss !== `https://${config.teamDomain}`) return false;
    if (![claims.aud].flat().includes(config.audience)) return false;
    if (typeof claims.exp !== 'number' || claims.exp <= seconds) return false;
    if (typeof claims.nbf === 'number' && claims.nbf > seconds + 60) return false;
    const jwk = (await keys(config.teamDomain)).find((k) => k.kid === header.kid);
    if (!jwk) return false;
    const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
    return await crypto.subtle.verify(algorithm, key, fromBase64Url(signature), new TextEncoder().encode(`${head}.${body}`));
  } catch {
    return false;
  }
}
