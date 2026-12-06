// AES-256-GCM for TINs. Ciphertext is bound to (owner, payee) through AAD, so a stolen row cannot be replayed on another payee.
// Format: v1.<iv b64>.<ciphertext+tag b64>. Key: TAX_TIN_ENCRYPTION_KEY = base64 of 32 random bytes (supabase secrets set ...).
// Key rotation: introduce "v2" + a second secret, decrypt by version prefix, re-encrypt lazily (not implemented: single key today).
export const KEY_VERSION = "v1";

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function importKey(rawB64: string | undefined | null): Promise<CryptoKey> {
  if (!rawB64) throw new Error("TAX_TIN_ENCRYPTION_KEY is not configured.");
  let bytes: Uint8Array;
  try { bytes = unb64(rawB64); } catch { throw new Error("TAX_TIN_ENCRYPTION_KEY must be base64."); }
  if (bytes.length !== 32) throw new Error("TAX_TIN_ENCRYPTION_KEY must be 32 bytes, base64 encoded.");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const aad = (ownerId: string, payeeId: string) => new TextEncoder().encode(`tin|${ownerId}|${payeeId}`);

export async function encryptTin(plain: string, ownerId: string, payeeId: string, key: CryptoKey): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(ownerId, payeeId) }, key, new TextEncoder().encode(plain)));
  return `${KEY_VERSION}.${b64(iv)}.${b64(ct)}`;
}

export async function decryptTin(enc: string, ownerId: string, payeeId: string, key: CryptoKey): Promise<string> {
  const [v, iv, ct] = String(enc ?? "").split(".");
  if (v !== KEY_VERSION || !iv || !ct) throw new Error("Unsupported TIN ciphertext.");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv), additionalData: aad(ownerId, payeeId) }, key, unb64(ct));
  return new TextDecoder().decode(pt);
}
