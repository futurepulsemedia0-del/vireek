// supabase/functions/status-api/index.ts
//
// Public status API (no auth):  GET /status/v1/summary   GET /status/v1/incidents
// Served at https://vireek.com/status/v1/* through the site proxy (vercel.json) and directly at
//   https://<project>.supabase.co/functions/v1/status-api/v1/*
// Data: public_status_summary_v1() / public_status_incidents_v1() (migration 20290312000101): no phones,
// tenants, regions or staff ids. Contract, limits and OpenAPI: ./contract.ts. Logic: ./handler.ts.
//
// Deploy: supabase functions deploy status-api --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { guardPublic } from "../_shared/http/publicGuardDeno.ts";
import { RATE_LIMIT_PER_MINUTE } from "./contract.ts";
import { CORS_HEADERS, createStatusHandler } from "./handler.ts";

let admin: ReturnType<typeof createClient> | null = null;

function db() {
  if (admin) return admin;
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return null;
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

const handler = createStatusHandler({
  rpc: (fn, args) => {
    const client = db();
    if (!client) return Promise.resolve({ data: null, error: { message: "server not configured" } });
    return client.rpc(fn, args) as PromiseLike<{ data: unknown; error: { message: string } | null }>;
  },
  // Cacheable read-only feed: a limiter outage lets the request through (fail-open).
  guard: (req) => guardPublic(req, { endpoint: "status-api", limit: RATE_LIMIT_PER_MINUTE, windowSeconds: 60, failClosed: false, headers: CORS_HEADERS }),
  now: () => Date.now(),
  requestId: () => crypto.randomUUID(),
  log: (event) => console.error(JSON.stringify({ fn: "status-api", ...event })),
});

Deno.serve(handler);
