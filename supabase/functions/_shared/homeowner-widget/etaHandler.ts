// supabase/functions/_shared/homeowner-widget/etaHandler.ts
//
// Request handler of the homeowner ETA/booking-card endpoint. Pure (Web Request/Response only): the data source and
// the rate limiter are injected, so it is unit-tested without Deno or a database.
//
// Contract:  POST  { "token": "<uuid>" }   ->  200 { card }  |  400 invalid  |  404 not_available  |  405  |  429  |  502
//  - The token is the job's secret link token. Unknown token, disabled tracking and closed-out jobs all return the
//    SAME 404 body: the endpoint is not a token oracle.
//  - The body never contains coordinates, the customer's name, photo URLs or review tokens (see etaCard.ts).
//  - Cache-Control: no-store everywhere.

import { buildEtaCard, type TrackingRow } from "./etaCard.ts";

export const UUID_RX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FixedWindowLimiter {
  /** Returns the seconds to wait when over the limit, or 0 when allowed. */
  hit(key: string): number;
}

export function createFixedWindowLimiter(max: number, windowMs: number, now: () => number = Date.now): FixedWindowLimiter {
  const buckets = new Map<string, { start: number; count: number }>();
  return {
    hit(key) {
      const t = now();
      if (buckets.size > 5000) {
        for (const [k, b] of buckets) if (t - b.start >= windowMs) buckets.delete(k);
      }
      const b = buckets.get(key);
      if (!b || t - b.start >= windowMs) {
        buckets.set(key, { start: t, count: 1 });
        return 0;
      }
      b.count += 1;
      return b.count > max ? Math.max(1, Math.ceil((b.start + windowMs - t) / 1000)) : 0;
    },
  };
}

export interface EtaHandlerDeps {
  fetchTracking(token: string): Promise<TrackingRow | null>;
  limiter: FixedWindowLimiter;
  now: () => number;
}

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function reply(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });
}

export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = fwd ? fwd.split(",")[0].trim() : req.headers.get("cf-connecting-ip") ?? "";
  return ip.slice(0, 64) || "unknown";
}

export async function handleEtaRequest(req: Request, deps: EtaHandlerDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" }, { Allow: "POST, OPTIONS" });

  const wait = deps.limiter.hit(clientKey(req));
  if (wait > 0) return reply(429, { error: "rate_limited" }, { "Retry-After": String(wait) });

  let token = "";
  try {
    const body = (await req.json()) as { token?: unknown };
    token = typeof body?.token === "string" ? body.token : "";
  } catch {
    return reply(400, { error: "invalid_request" });
  }
  if (!UUID_RX.test(token)) return reply(400, { error: "invalid_request" });

  let row: TrackingRow | null;
  try {
    row = await deps.fetchTracking(token);
  } catch {
    return reply(502, { error: "upstream_unavailable" });
  }
  const card = buildEtaCard(row, deps.now());
  if (!card) return reply(404, { error: "not_available" });
  return reply(200, { card }, { "Retry-After": String(card.poll_after_seconds) });
}
