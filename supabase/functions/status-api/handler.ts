// supabase/functions/status-api/handler.ts
//
// Request handling for the public status API. No Deno / npm imports: everything I/O is injected, so the
// whole flow (CORS, methods, limiter, validation, cache, ETag, stale-on-error) is unit-testable.

import {
  parseIncidentsQuery,
  parseSummaryQuery,
  resolveRoute,
} from "./contract.ts";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
  "Access-Control-Expose-Headers": "ETag, Retry-After, X-Request-Id, X-Status-Stale",
  "Access-Control-Max-Age": "86400",
};

/** Browser/CDN caching. Short on purpose: this is a status page. */
const CACHE_OK = "public, max-age=30, s-maxage=60, stale-while-revalidate=300, stale-if-error=3600";
const CACHE_STALE = "public, max-age=10";

/** Per-isolate memo: absorbs bursts so the database sees at most ~1 query per key per FRESH_MS. */
export const FRESH_MS = 15_000;
/** If the database fails we may serve the last good payload for this long, flagged with X-Status-Stale. */
export const STALE_MAX_MS = 300_000;
const MEMO_MAX_KEYS = 64;

export interface StatusDeps {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
  /** Rate limiter gate: a Response (429/503) to send, or null to continue. Must never throw. */
  guard(req: Request): Promise<Response | null>;
  now(): number;
  requestId(): string;
  log?(event: Record<string, unknown>): void;
}

interface MemoEntry { body: string; etag: string; at: number }

function errorResponse(status: number, error: string, message: string, requestId: string, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Request-Id": requestId,
      ...extra,
    },
  });
}

async function weakEtag(data: unknown): Promise<string> {
  // generated_at changes on every computation; leaving it out keeps If-None-Match useful.
  const { generated_at: _ignored, ...rest } = data as Record<string, unknown>;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(rest)));
  const hex = Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  return `W/"${hex}"`;
}

function etagMatches(header: string | null, etag: string): boolean {
  if (!header) return false;
  if (header.trim() === "*") return true;
  const strip = (v: string) => v.trim().replace(/^W\//, "");
  return header.split(",").some((candidate) => strip(candidate) === strip(etag));
}

function validShape(route: "summary" | "incidents", data: unknown): boolean {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const d = data as Record<string, unknown>;
  if (route === "summary") return typeof d.status === "string" && Array.isArray(d.components) && Array.isArray(d.active_incidents);
  return Array.isArray(d.incidents) && "next_cursor" in d;
}

export function createStatusHandler(deps: StatusDeps): (req: Request) => Promise<Response> {
  const memo = new Map<string, MemoEntry>();

  function remember(key: string, entry: MemoEntry) {
    if (!memo.has(key) && memo.size >= MEMO_MAX_KEYS) {
      const oldest = memo.keys().next().value;
      if (oldest !== undefined) memo.delete(oldest);
    }
    memo.set(key, entry);
  }

  return async function handle(req: Request): Promise<Response> {
    const requestId = deps.requestId();

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== "GET" && req.method !== "HEAD") {
      return errorResponse(405, "method_not_allowed", "Only GET, HEAD and OPTIONS are supported.", requestId, { Allow: "GET, HEAD, OPTIONS" });
    }

    // Rate limit first: nothing below (validation, memo, database) is reachable for a blocked client.
    const blocked = await deps.guard(req);
    if (blocked) return blocked;

    const url = new URL(req.url);
    const route = resolveRoute(url.pathname);
    if (!route) return errorResponse(404, "not_found", "Unknown path. Available: /v1/summary, /v1/incidents.", requestId);

    let rpcName: string;
    let rpcArgs: Record<string, unknown>;
    if (route === "summary") {
      const q = parseSummaryQuery(url.searchParams);
      if (!q.ok) return errorResponse(400, "bad_request", q.message, requestId);
      rpcName = "public_status_summary_v1";
      rpcArgs = {};
    } else {
      const q = parseIncidentsQuery(url.searchParams);
      if (!q.ok) return errorResponse(400, "bad_request", q.message, requestId);
      rpcName = "public_status_incidents_v1";
      rpcArgs = {
        p_days: q.value.days,
        p_limit: q.value.limit,
        p_before_ts: q.value.beforeTs,
        p_before_id: q.value.beforeId,
        p_component: q.value.component,
        p_state: q.value.state,
      };
    }

    const key = `${rpcName}:${JSON.stringify(rpcArgs)}`;
    const now = deps.now();
    let entry = memo.get(key);
    let stale = false;

    if (!entry || now - entry.at > FRESH_MS) {
      let fresh: MemoEntry | null = null;
      try {
        const { data, error } = await deps.rpc(rpcName, rpcArgs);
        if (!error && validShape(route, data)) {
          fresh = { body: JSON.stringify(data), etag: await weakEtag(data), at: now };
        } else {
          deps.log?.({ event: "status_rpc_failed", rpc: rpcName, request_id: requestId, reason: error ? "db_error" : "bad_shape" });
        }
      } catch {
        deps.log?.({ event: "status_rpc_failed", rpc: rpcName, request_id: requestId, reason: "exception" });
      }
      if (fresh) {
        remember(key, fresh);
        entry = fresh;
      } else if (entry && now - entry.at <= STALE_MAX_MS) {
        stale = true; // serve the last good payload rather than an error, and say so
      } else {
        memo.delete(key);
        return errorResponse(503, "unavailable", "Status data is temporarily unavailable. Please retry shortly.", requestId, { "Retry-After": "30" });
      }
    }

    const headers: Record<string, string> = {
      ...CORS_HEADERS,
      "Cache-Control": stale ? CACHE_STALE : CACHE_OK,
      ETag: entry!.etag,
      "X-Content-Type-Options": "nosniff",
      "X-Request-Id": requestId,
    };
    if (stale) headers["X-Status-Stale"] = "1";

    if (etagMatches(req.headers.get("If-None-Match"), entry!.etag)) return new Response(null, { status: 304, headers });

    headers["Content-Type"] = "application/json; charset=utf-8";
    return new Response(req.method === "HEAD" ? null : entry!.body, { status: 200, headers });
  };
}
