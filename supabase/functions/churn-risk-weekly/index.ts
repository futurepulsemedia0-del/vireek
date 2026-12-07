// supabase/functions/churn-risk-weekly/index.ts
//
// Weekly churn-risk forecast. Scores every owner account from usage decline, payment failures and support
// volume (rules-v1, see ../_shared/churn-risk/scoring.ts) and stores one snapshot per account per ISO week
// in account_churn_risk. Idempotent for the same week. Sends nothing to customers.
//
// Deploy WITHOUT JWT verification (auth is the shared secret):
//   supabase functions deploy churn-risk-weekly --no-verify-jwt
// Secret: CHURN_RISK_CRON_SECRET (required; empty => every call is rejected)
// Call:   POST with header `x-churn-secret` (weekly via pg_cron -> dispatch_churn_risk_weekly()).

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { handleChurnRiskWeekly } from "../_shared/churn-risk/handler.ts";

Deno.serve((req: Request) => {
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return handleChurnRiskWeekly(req, {
    secret: Deno.env.get("CHURN_RISK_CRON_SECRET") ?? "",
    admin,
    log: (msg, extra) => console.error(msg, extra ?? {}),
  });
});
