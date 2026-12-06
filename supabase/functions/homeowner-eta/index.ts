// supabase/functions/homeowner-eta/index.ts
//
// ETA / booking card data for the homeowner PWA (home-screen card, push deep link, service-worker refresh).
// Public by design (the homeowner has no account): the job's secret link token is the credential, validated by the
// existing token-gated SECURITY DEFINER function get_job_tracking(). No service-role key is used here.
//
// Deploy:  supabase functions deploy homeowner-eta --no-verify-jwt
// Secrets: SUPABASE_URL, SUPABASE_ANON_KEY (already provided by the platform).

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { createFixedWindowLimiter, handleEtaRequest } from "../_shared/homeowner-widget/etaHandler.ts";
import type { TrackingRow } from "../_shared/homeowner-widget/etaCard.ts";

const db = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Best-effort per-isolate limit (60 requests / minute / client IP). A shared limit is an open decision (see docs).
const limiter = createFixedWindowLimiter(60, 60_000);

Deno.serve((req: Request) =>
  handleEtaRequest(req, {
    limiter,
    now: Date.now,
    fetchTracking: async (token) => {
      const { data, error } = await db.rpc("get_job_tracking", { p_token: token });
      if (error) throw new Error("rpc_failed");
      return (data ?? null) as TrackingRow | null;
    },
  })
);
