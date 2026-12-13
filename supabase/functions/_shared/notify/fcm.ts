// supabase/functions/_shared/notify/fcm.ts
//
// Firebase Cloud Messaging (HTTP v1) sender for the native iOS / Android app.
// Secret (supabase secrets set FCM_SERVICE_ACCOUNT_JSON='<service-account JSON>'):
//   Firebase console → Project settings → Service accounts → Generate new private key.

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface FcmMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  androidChannel?: string;
  interruptionLevel?: string;
  category?: string;
  severity?: string;
  haptic?: string;
  /** Sound tier id (soundTiers.ts); sent as data.tier. */
  tier?: string;
  /** "default" (also when omitted) = system sound; null = no sound, the `sound` key is omitted from aps. */
  iosSound?: "default" | null;
  /** Seconds a provider may hold an undelivered message (android.ttl + apns-expiration). Omitted = provider default. */
  ttlSeconds?: number;
}
/** Exists on every installed app version, so it is a safe fallback when no channel is given. */
export const DEFAULT_ANDROID_CHANNEL = "vireek_normal";
/** `status` = provider HTTP status (0 = network error / timeout). `retryable` = worth another attempt. */
export type FcmResult = { ok: true } | { ok: false; unregistered: boolean; status?: number; retryable?: boolean };

let account: ServiceAccount | null | undefined;
let cached: { token: string; exp: number } | null = null;

function loadAccount(): ServiceAccount | null {
  if (account !== undefined) return account;
  try {
    const parsed = JSON.parse(Deno.env.get("FCM_SERVICE_ACCOUNT_JSON") ?? "null") as Partial<ServiceAccount> | null;
    account = parsed?.project_id && parsed.client_email && parsed.private_key ? (parsed as ServiceAccount) : null;
  } catch {
    account = null;
  }
  return account;
}

export function isFcmConfigured(): boolean {
  return loadAccount() !== null;
}

function b64url(input: string | ArrayBuffer): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function accessToken(a: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.token;

  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: a.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const pem = a.private_key.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));

  const res = await fetch("https://oauth2.googleapis.com/token", {
    signal: AbortSignal.timeout(8000),
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${b64url(signature)}`,
    }),
  });
  if (!res.ok) throw new Error(`fcm_oauth_${res.status}`);
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, exp: now + json.expires_in };
  return json.access_token;
}

/** Pure builder (no I/O). Every message carries a channel id. */
export function buildFcmMessage(token: string, m: FcmMessage, nowSec: number = Math.floor(Date.now() / 1000)): Record<string, unknown> {
  const channel = m.androidChannel || DEFAULT_ANDROID_CHANNEL;
  const ttl = Number.isFinite(m.ttlSeconds) && (m.ttlSeconds as number) > 0 ? Math.floor(m.ttlSeconds as number) : null;
  return {
    token,
    notification: { title: m.title, body: m.body },
    data: {
      url: m.url, tag: m.tag, channel,
      ...(m.severity ? { severity: m.severity } : {}),
      ...(m.haptic ? { haptic: m.haptic } : {}),
      ...(m.tier ? { tier: m.tier } : {}),
    },
    android: { priority: "HIGH", ...(ttl ? { ttl: `${ttl}s` } : {}), notification: { tag: m.tag, channel_id: channel } },
    apns: {
      headers: { "apns-priority": "10", ...(ttl ? { "apns-expiration": String(nowSec + ttl) } : {}) },
      payload: { aps: {
        ...(m.iosSound === null ? {} : { sound: "default" }),
        "thread-id": m.tag,
        ...(m.interruptionLevel ? { "interruption-level": m.interruptionLevel } : {}),
        ...(m.category ? { category: m.category } : {}),
      } },
    },
  };
}

/** Data-only message for Android. `channel` is always included. */
export function buildFcmDataMessage(token: string, data: Record<string, string>, opts: { androidChannel?: string; ttlSeconds?: number } = {}): Record<string, unknown> {
  const channel = opts.androidChannel || data.channel || DEFAULT_ANDROID_CHANNEL;
  const ttl = Number.isFinite(opts.ttlSeconds) && (opts.ttlSeconds as number) > 0 ? Math.floor(opts.ttlSeconds as number) : null;
  return { token, data: { ...data, channel }, android: { priority: "HIGH", ...(ttl ? { ttl: `${ttl}s` } : {}) } };
}

async function postFcm(account: ServiceAccount, message: Record<string, unknown>): Promise<FcmResult> {
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    signal: AbortSignal.timeout(8000),
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(account)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (res.ok) return { ok: true };

  let code = "";
  try {
    const json = (await res.json()) as { error?: { status?: string; details?: Array<{ errorCode?: string }> } };
    code = json.error?.details?.find((d) => d.errorCode)?.errorCode ?? json.error?.status ?? "";
  } catch {
    /* non-JSON error body */
  }
  const unregistered = res.status === 404 || code === "UNREGISTERED";
  return { ok: false, unregistered, status: res.status, retryable: !unregistered && (res.status === 408 || res.status === 429 || res.status >= 500) };
}

/** Never throws: a timeout / network error / OAuth failure becomes a retryable result instead of an exception. */
async function safePost(a: ServiceAccount, message: Record<string, unknown>): Promise<FcmResult> {
  try {
    return await postFcm(a, message);
  } catch (e) {
    const oauth = /^fcm_oauth_(\d+)$/.exec(e instanceof Error ? e.message : "");
    const status = oauth ? Number(oauth[1]) : 0;
    return { ok: false, unregistered: false, status, retryable: status === 0 || status === 429 || status >= 500 };
  }
}

export async function sendFcm(token: string, m: FcmMessage): Promise<FcmResult> {
  const a = loadAccount();
  if (!a) return { ok: false, unregistered: false };
  return safePost(a, buildFcmMessage(token, m));
}

export async function sendFcmData(token: string, data: Record<string, string>, opts: { androidChannel?: string; ttlSeconds?: number } = {}): Promise<FcmResult> {
  const a = loadAccount();
  if (!a) return { ok: false, unregistered: false };
  return safePost(a, buildFcmDataMessage(token, data, opts));
}
