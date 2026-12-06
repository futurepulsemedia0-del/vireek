// supabase/functions/region-probe/index.ts
//
// Staff-only enforcement probe for a data region (ADR-0001, gap E8).
//
//   POST { "action": "report" }                     -> read-only: what the control-plane database can prove
//                                                      for every region (public.data_residency_probe).
//   POST { "action": "probe", "region": "eu" }      -> gathers evidence from that region's own data plane
//                                                      (identity + private buckets), stores the result with
//                                                      public.record_region_probe and returns the verdict.
//
// The verdict is 'enforced' or 'not_enforced' and is decided by the database, never by this function.
// A passing result is what allows staff to set data_regions.enforced_at (a trigger refuses it otherwise).
// The response contains booleans, region labels and check names only: no URL, key or raw error text.
//
// uk / au have no data plane and ADR-0001 does not allow serving them from another plane until counsel
// agrees, so probing them reports not_enforced with the reason `not_provisioned`. That is the intended answer.
//
// Security: Bearer JWT of a profiles.is_staff user, checked here with the service role. The function never
// falls back to another region's plane (resolveDataPlane is fail-closed).
// Deploy: supabase functions deploy region-probe   (JWT verification stays ON)

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { RegionNotProvisionedError, isRegionCode, resolveDataPlane } from "../../../src/lib/trustPack/regions.ts";
import { buildRemoteEvidence, type BucketInfo, type PlaneObservation } from "../_shared/trust/probe.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const MAX_BODY_BYTES = 1024;
const PLANE_TIMEOUT_MS = 8000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
const fail = (code: string, message: string, status: number) => json({ ok: false, code, message }, status);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return fail("method_not_allowed", "Method not allowed.", 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !anon || !svc) return fail("server_not_configured", "Server is not configured.", 500);

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return fail("unauthorized", "Sign in as Vireek staff.", 401);

  const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u, error: uErr } = await caller.auth.getUser();
  if (uErr || !u?.user) return fail("unauthorized", "Invalid or expired session.", 401);

  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: staff } = await admin.from("profiles").select("is_staff").eq("id", u.user.id).maybeSingle();
  if (!staff?.is_staff) return fail("forbidden", "Staff only.", 403);

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail("too_large", "Request is too large.", 413);
  let body: { action?: unknown; region?: unknown };
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return fail("invalid_json", "Invalid JSON body.", 400);
  }
  const action = body.action ?? "probe";

  // ------------------------------------------------------------------ report (read-only)
  if (action === "report") {
    const { data, error } = await admin.rpc("data_residency_probe", { p_region: null });
    if (error) return fail("server_error", "Could not read the probe report.", 500);
    return json({ ok: true, ...data });
  }
  if (action !== "probe") return fail("bad_action", "Unknown action.", 400);

  // ------------------------------------------------------------------ probe one region
  if (!isRegionCode(body.region)) return fail("validation", "Unknown region.", 422);
  const region = body.region;

  const primaryEnv = Deno.env.get("PRIMARY_REGION");
  const primary = isRegionCode(primaryEnv) ? primaryEnv : "us";

  let remote: ReturnType<typeof buildRemoteEvidence> | null = null;
  if (region !== primary) {
    let obs: PlaneObservation;
    try {
      const plane = resolveDataPlane(region, null, (k) => Deno.env.get(k));
      const client = createClient(plane.url, plane.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(PLANE_TIMEOUT_MS) }) },
      });
      const { data: planeRegion, error: idErr } = await client.rpc("plane_region");
      if (idErr) {
        obs = { planeRegion: null, buckets: null, failure: "unreachable" };
      } else {
        const { data: buckets, error: bErr } = await client.storage.listBuckets();
        const list: BucketInfo[] | null = bErr || !buckets ? null : buckets.map((b) => ({ id: b.id, public: b.public === true }));
        obs = { planeRegion, buckets: list };
      }
    } catch (e) {
      obs = { planeRegion: null, buckets: null, failure: e instanceof RegionNotProvisionedError ? "not_provisioned" : "unreachable" };
    }
    remote = buildRemoteEvidence(region, obs);
  }

  const { data: result, error } = await admin.rpc("record_region_probe", {
    p_region: region,
    p_remote: remote,
    p_checked_by: u.user.id,
  });
  if (error) {
    console.error(JSON.stringify({ event: "region_probe_failed", region, code: error.code }));
    return fail("server_error", "Could not record the probe result.", 500);
  }

  console.log(JSON.stringify({ event: "region_probe", region, verdict: result?.verdict, blocking: result?.blocking, by: u.user.id }));
  return json({ ok: true, ...result, remote_failure: remote?.failure ?? null });
});
