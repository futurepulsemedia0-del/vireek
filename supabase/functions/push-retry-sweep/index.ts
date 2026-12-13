// supabase/functions/push-retry-sweep/index.ts
//
// Cron entry point that makes instant alerts (emergency call, missed call, new lead) reliable:
//   1. finds notifications whose push delivery needs another attempt (ledger rows in 'retry', or a crashed
//      attempt whose lease expired) and alerts whose first dispatch never finished (lost pg_net call);
//   2. re-invokes send-push-notification for each one. That function claims every target through the delivery
//      ledger, so targets that were already sent are skipped: re-dispatching can never double-send;
//   3. closes ledger rows that ran out of attempts.
//
// Bounded: at most MAX_PER_RUN notifications per run, MAX_PARALLEL at a time, 10 s per call.
// Fails closed: without CRON_SECRET it refuses to run. Kill switch: set PUSH_RETRY_DISABLED=true.
//
// DEPLOYMENT:
//   supabase functions deploy push-retry-sweep --no-verify-jwt
//   supabase secrets set CRON_SECRET=<long random value>     (already set if callback-promise-sweep runs)
// Call it EVERY MINUTE from the same external cron, with header:  X-Cron-Secret: <CRON_SECRET>
// Secrets used: CRON_SECRET, PUSH_DISPATCH_SECRET (same value send-push-notification checks), SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { checkSharedSecret } from "../_shared/http/core.ts";
import { MAX_DELIVERY_ATTEMPTS } from "../_shared/notify/alertPolicy.ts";

const MAX_PER_RUN = 25;
const MAX_PARALLEL = 5;
const CALL_TIMEOUT_MS = 10_000;
const JSON_HEADERS = { "Content-Type": "application/json" };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) {
    console.error(JSON.stringify({ event: "push_retry_sweep_not_configured", missing: "CRON_SECRET" }));
    return json({ error: "Not configured" }, 500);
  }
  if (!checkSharedSecret(cronSecret, req.headers.get("X-Cron-Secret"))) return json({ error: "Unauthorized" }, 401);

  if (Deno.env.get("PUSH_RETRY_DISABLED") === "true") return json({ success: true, disabled: true });

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const dispatchSecret = Deno.env.get("PUSH_DISPATCH_SECRET");
  if (!url || !key || !dispatchSecret) {
    console.error(JSON.stringify({ event: "push_retry_sweep_not_configured", missing: "supabase_or_dispatch_secret" }));
    return json({ error: "Not configured" }, 500);
  }

  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: due, error: dueError } = await admin.rpc("push_delivery_due", {
    p_limit: MAX_PER_RUN,
    p_max_attempts: MAX_DELIVERY_ATTEMPTS,
  });
  if (dueError) {
    console.error(JSON.stringify({ event: "push_retry_due_failed", message: dueError.message }));
    return json({ error: "Lookup failed" }, 500);
  }

  const ids = ((due ?? []) as Array<{ notification_id: string }>).map((r) => r.notification_id);
  let dispatched = 0;
  let failed = 0;

  for (let i = 0; i < ids.length; i += MAX_PARALLEL) {
    const batch = ids.slice(i, i + MAX_PARALLEL);
    const results = await Promise.allSettled(
      batch.map(async (id) => {
        const res = await fetch(`${url}/functions/v1/send-push-notification`, {
          method: "POST",
          headers: { ...JSON_HEADERS, "x-push-dispatch-secret": dispatchSecret },
          body: JSON.stringify({ notification_id: id, retry: true }),
          signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`status_${res.status}`);
      }),
    );
    for (const r of results) r.status === "fulfilled" ? dispatched++ : failed++;
  }

  const { data: closed } = await admin.rpc("push_delivery_finalize_exhausted", { p_max_attempts: MAX_DELIVERY_ATTEMPTS });
  const { data: purged } = await admin.rpc("push_delivery_purge", { p_days: 30, p_limit: 5000 });

  console.log(JSON.stringify({ event: "push_retry_sweep_done", due: ids.length, dispatched, failed, closed: typeof closed === "number" ? closed : 0, purged: typeof purged === "number" ? purged : 0 }));
  return json({ success: true, due: ids.length, dispatched, failed, closed: typeof closed === "number" ? closed : 0, purged: typeof purged === "number" ? purged : 0 });
});
