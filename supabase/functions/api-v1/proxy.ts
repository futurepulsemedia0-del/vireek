// supabase/functions/api-v1/proxy.ts
// Behind api.vireek.com the platform sees the Worker's address, not the caller's. The Worker therefore
// sends the caller's address together with a shared secret. Without the right secret the value is ignored.
// Also imported by worker/api.ts, so it must stay free of Deno APIs.
import { clientIp } from "./contract.ts";

export const PROXY_SECRET_HEADER = "x-vireek-proxy-secret";
export const PROXY_IP_HEADER = "x-vireek-client-ip";
export const PROXY_SECRET_MIN_LENGTH = 32;

/** Constant-time for equal lengths; the length of a random secret is not sensitive. */
function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Caller address for the key's IP allowlist.
 * - No proxy header: a direct call to the function, exactly as before.
 * - Proxy header with the right secret: the address the Worker saw.
 * - Proxy header with a wrong or unconfigured secret: unknown (a key with an allowlist is refused).
 */
export function callerIpFrom(headers: { get(name: string): string | null }, secret: string | undefined): string | null {
  const given = headers.get(PROXY_SECRET_HEADER);
  if (given === null) return clientIp(headers);
  if (!secret || secret.length < PROXY_SECRET_MIN_LENGTH || !sameSecret(given, secret)) return null;
  return clientIp({ get: (name) => (name === "cf-connecting-ip" ? headers.get(PROXY_IP_HEADER) : null) });
}
