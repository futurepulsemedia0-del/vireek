// supabase/functions/_shared/reputation/adapters.ts
//
// Podium + Birdeye review-import adapters. PURE and dependency-free: every
// network call goes through an injected `Http` function, so the whole module
// is unit-tested with a fake (src/lib/reputationAdapters.test.ts) and
// providers.ts only wires the real `fetchJson` into it.
//
// ┌──────────────────────────────────────────────────────────────────────┐
// │ NOT LIVE-VERIFIED. No Podium or Birdeye account was available when    │
// │ this was written. URLs, pagination keys and payload field names below │
// │ are the best-known shapes and are isolated in PODIUM / BIRDEYE and in │
// │ the normalizers' alias lists. TODO(owner): run one real sync per      │
// │ provider and correct anything that differs before announcing it.      │
// └──────────────────────────────────────────────────────────────────────┘
//
// Honesty rules (same as engine.ts): a review is only what the provider
// returned; malformed rows are dropped, never repaired or guessed.

import { BODY_MAX, NAME_MAX, REPLY_MAX, clip, safeReviewUrl, type NormalizedReview } from "./engine.ts";

export type Http = (url: string, init?: RequestInit) => Promise<unknown>;

// TODO(owner): confirm every value in these two blocks against each provider's developer docs.
export const PODIUM = {
  authorizeUrl: "https://api.podium.com/oauth/authorize",
  tokenUrl: "https://api.podium.com/oauth/token",
  apiBase: "https://api.podium.com/v4",
  pageSize: 100,
} as const;

export const BIRDEYE = {
  apiBase: "https://api.birdeye.com/resources/v1",
  pageSize: 25,
} as const;

// ---------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------

// Provider payloads are untrusted JSON; every field is validated below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Raw = any;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** First non-empty value among the candidate keys (provider docs drift; aliases keep us tolerant). */
function pick(r: Raw, keys: string[]): unknown {
  for (const k of keys) {
    const v = r?.[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return null;
}

/** ISO string from an ISO/RFC date string or epoch seconds/milliseconds; null when unparseable. */
export function toIso(v: unknown): string | null {
  let ms: number;
  if (typeof v === "number" && Number.isFinite(v)) ms = v < 1e11 ? v * 1000 : v;
  else if (typeof v === "string" && v.trim()) ms = Date.parse(v.trim());
  else return null;
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  return y >= 2000 && y <= 2100 ? d.toISOString() : null;
}

/** 1-5 integer (rounds halves like 4.5) or null. */
export function toStars(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 1 && r <= 5 ? r : null;
}

/** Where the provider says the review originally lived (google, facebook, …), sanitized for display/dedupe. */
export function cleanOriginSite(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.toLowerCase().replace(/[^a-z0-9 ._-]/g, "").trim().slice(0, 40);
  return s || null;
}

/** Never let a credential reach `review_connections.last_error` (readable by team members) or logs. */
export async function guarded<T>(secret: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!secret) throw e;
    const msg = e instanceof Error ? e.message : String(e);
    const err = new Error(msg.split(secret).join("***").split(encodeURIComponent(secret)).join("***"));
    // Keep the HTTP status so providers.ts can still map 401/403 -> needs_reauth.
    const status = (e as { status?: unknown })?.status;
    if (typeof status === "number") (err as Error & { status?: number }).status = status;
    throw err;
  }
}

// ---------------------------------------------------------------------
// Podium (OAuth 2.0, one connection per Podium location)
// ---------------------------------------------------------------------

export function podiumAuthUrl(input: { clientId: string; redirectUri: string; state: string; scopes: string }): string {
  const u = new URL(PODIUM.authorizeUrl);
  u.searchParams.set("client_id", input.clientId);
  u.searchParams.set("redirect_uri", input.redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", input.scopes);
  u.searchParams.set("state", input.state);
  return u.toString();
}

export function podiumTokenBody(
  clientId: string,
  clientSecret: string,
  grant: { code: string; redirectUri: string } | { refreshToken: string },
): URLSearchParams {
  const p = new URLSearchParams({ client_id: clientId, client_secret: clientSecret });
  if ("code" in grant) {
    p.set("grant_type", "authorization_code");
    p.set("code", grant.code);
    p.set("redirect_uri", grant.redirectUri);
  } else {
    p.set("grant_type", "refresh_token");
    p.set("refresh_token", grant.refreshToken);
  }
  return p;
}

const podiumInit = (token: string): RequestInit => ({ headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });

function rows(body: Raw): Raw[] {
  const d = body?.data ?? body?.reviews ?? body?.locations ?? body?.items;
  return Array.isArray(d) ? d : [];
}

function nextCursor(body: Raw): string {
  const c = body?.metadata?.nextCursor ?? body?.pagination?.nextCursor ?? body?.nextCursor ?? "";
  return typeof c === "string" ? c : "";
}

export async function listPodiumLocations(http: Http, token: string, maxPages = 5): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  let cursor = "";
  for (let i = 0; i < maxPages; i++) {
    const url = `${PODIUM.apiBase}/locations?limit=${PODIUM.pageSize}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const body = await http(url, podiumInit(token));
    for (const l of rows(body)) {
      const id = String(pick(l, ["uid", "id"]) ?? "");
      if (!id) continue;
      out.push({ id, name: clip(pick(l, ["name", "displayName"]) ?? id, NAME_MAX) || id });
    }
    cursor = nextCursor(body);
    if (!cursor) break;
  }
  return out;
}

export async function fetchPodiumReviews(http: Http, token: string, locationUid: string, maxPages = 5): Promise<NormalizedReview[]> {
  const out: NormalizedReview[] = [];
  let cursor = "";
  for (let i = 0; i < maxPages; i++) {
    const url =
      `${PODIUM.apiBase}/reviews?locationUid=${encodeURIComponent(locationUid)}&limit=${PODIUM.pageSize}` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : "");
    const body = await http(url, podiumInit(token));
    for (const raw of rows(body)) {
      const n = normalizePodiumReview(raw);
      if (n) out.push(n);
    }
    cursor = nextCursor(body);
    if (!cursor) break;
  }
  return out;
}

/** Podium review -> normalized. Returns null for malformed rows. */
export function normalizePodiumReview(r: Raw): NormalizedReview | null {
  if (!isObj(r)) return null;
  const id = String(pick(r, ["uid", "id", "reviewUid"]) ?? "");
  const rating = toStars(pick(r, ["rating", "stars", "starRating"]));
  const at = toIso(pick(r, ["publishedAt", "createdAt", "created_at", "reviewedAt", "date"]));
  if (!id || rating === null || !at) return null;
  const reviewer = isObj(r.reviewer) ? r.reviewer : isObj(r.author) ? r.author : null;
  const name = pick(reviewer, ["name", "displayName"]) ?? pick(r, ["reviewerName", "authorName", "author"]);
  const replyRaw = pick(r, ["response", "reply", "ownerResponse"]);
  const replyText = typeof replyRaw === "string" ? replyRaw : isObj(replyRaw) ? String(pick(replyRaw, ["body", "text", "comment"]) ?? "") : "";
  const replyAt = isObj(replyRaw) ? toIso(pick(replyRaw, ["publishedAt", "createdAt", "updatedAt"])) : null;
  return {
    platform: "podium",
    external_id: id.slice(0, 200),
    reviewer_name: clip(name ?? "Anonymous", NAME_MAX) || "Anonymous",
    rating,
    body: clip(pick(r, ["body", "text", "content", "comment"]), BODY_MAX) || null,
    reviewed_at: at,
    review_url: safeReviewUrl(pick(r, ["url", "reviewUrl", "link"])),
    existing_reply: clip(replyText, REPLY_MAX) ? { text: clip(replyText, REPLY_MAX), at: replyAt } : null,
    origin_site: cleanOriginSite(pick(r, ["siteName", "site", "source", "platform"])),
  };
}

// ---------------------------------------------------------------------
// Birdeye (per-business API key supplied BY THE TENANT, stored encrypted)
// ---------------------------------------------------------------------

const BIRDEYE_ID_RE = /^[0-9]{3,20}$/;

/** Birdeye business ids are numeric. Accepts a pasted id only. */
export function normalizeBirdeyeBusinessId(input: unknown): string | null {
  const v = String(input ?? "").trim();
  return BIRDEYE_ID_RE.test(v) ? v : null;
}

/** API keys are secrets: printable ASCII, no whitespace, bounded. Shape only — Birdeye decides validity. */
export function normalizeBirdeyeApiKey(input: unknown): string | null {
  const v = String(input ?? "").trim();
  return /^[\x21-\x7e]{8,200}$/.test(v) ? v : null;
}

const birdeyeUrl = (path: string, apiKey: string, extra = "") => `${BIRDEYE.apiBase}${path}?api_key=${encodeURIComponent(apiKey)}${extra}`;

/** Cheap credential + business check used when the owner connects. */
export async function lookupBirdeyeBusiness(http: Http, apiKey: string, businessId: string): Promise<{ id: string; name: string }> {
  const b = (await guarded(apiKey, () => http(birdeyeUrl(`/business/${encodeURIComponent(businessId)}`, apiKey), { headers: { Accept: "application/json" } }))) as Raw;
  const name = clip(pick(b, ["name", "alias", "businessName"]) ?? "", NAME_MAX);
  if (!isObj(b) || (!name && !pick(b, ["businessId", "id"]))) throw new Error("Birdeye business not found.");
  return { id: businessId, name: name || `Birdeye ${businessId}` };
}

export async function fetchBirdeyeReviews(http: Http, apiKey: string, businessId: string, maxPages = 5): Promise<NormalizedReview[]> {
  const out: NormalizedReview[] = [];
  for (let page = 0; page < maxPages; page++) {
    const url = birdeyeUrl(`/review/businessId/${encodeURIComponent(businessId)}`, apiKey, `&sindex=${page * BIRDEYE.pageSize}&count=${BIRDEYE.pageSize}`);
    const body = (await guarded(apiKey, () =>
      http(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: "{}" }),
    )) as Raw;
    const list: Raw[] = Array.isArray(body) ? body : rows(body);
    for (const raw of list) {
      const n = normalizeBirdeyeReview(raw);
      if (n) out.push(n);
    }
    if (list.length < BIRDEYE.pageSize) break;
  }
  return out;
}

/** Birdeye review -> normalized. Returns null for malformed rows. */
export function normalizeBirdeyeReview(r: Raw): NormalizedReview | null {
  if (!isObj(r)) return null;
  const id = String(pick(r, ["reviewId", "id", "uid"]) ?? "");
  const rating = toStars(pick(r, ["rating", "stars"]));
  const at = toIso(pick(r, ["reviewDate", "date", "createdAt", "created_at"]));
  if (!id || rating === null || !at) return null;
  const reviewer = isObj(r.reviewer) ? r.reviewer : null;
  const parts = [pick(reviewer, ["firstName"]), pick(reviewer, ["lastName"])].filter((x) => typeof x === "string" && x).join(" ");
  const name = parts || pick(reviewer, ["nickName", "name", "displayName"]) || pick(r, ["reviewerName", "author"]);
  const replyRaw = pick(r, ["response", "reply", "ownerResponse"]);
  const replyText = typeof replyRaw === "string" ? replyRaw : isObj(replyRaw) ? String(pick(replyRaw, ["text", "comment", "body"]) ?? "") : "";
  return {
    platform: "birdeye",
    external_id: id.slice(0, 200),
    reviewer_name: clip(name ?? "Anonymous", NAME_MAX) || "Anonymous",
    rating,
    body: clip(pick(r, ["comments", "text", "body", "content"]), BODY_MAX) || null,
    reviewed_at: at,
    review_url: safeReviewUrl(pick(r, ["uniqueReviewUrl", "reviewUrl", "url"])),
    existing_reply: clip(replyText, REPLY_MAX) ? { text: clip(replyText, REPLY_MAX), at: null } : null,
    origin_site: cleanOriginSite(pick(r, ["sourceType", "source", "site"])),
  };
}
