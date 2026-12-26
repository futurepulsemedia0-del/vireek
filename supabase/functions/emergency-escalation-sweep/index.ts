// supabase/functions/emergency-escalation-sweep/index.ts
//
// Cron (every 1-2 min): re-dispatches emergencies that were flagged but never escalated. Only active when
// EMERGENCY_AUTO_ESCALATE=on (otherwise another system owns the hand-off and this would double page).
// Auth: X-Cron-Secret must equal CRON_SECRET. Unlike older tick functions this FAILS CLOSED when CRON_SECRET is unset.
// agent-governance: exempt(safety_critical) re-triggers the existing emergency escalation; sends nothing itself.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { createEscalationDeps, dispatchEmergencyEscalation } from "../_shared/emergency/escalationDispatch.ts";
import { runEscalationSweep, SWEEP_MAX_ATTEMPTS, type StuckCall } from "../_shared/emergency/escalationSweep.ts";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const cronSecret = Deno.env.get("CRON_SECRET");
  if (!cronSecret) return json({ error: "Server misconfiguration" }, 503);
  if (req.headers.get("X-Cron-Secret") !== cronSecret) return json({ error: "Unauthorized" }, 401);
  if (Deno.env.get("EMERGENCY_AUTO_ESCALATE") !== "on") return json({ skipped: true, reason: "auto_escalate_off" });

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json({ error: "Server misconfiguration" }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const env = (k: string) => Deno.env.get(k);
  const dispatchDeps = createEscalationDeps(admin, env);

  try {
    const summary = await runEscalationSweep({
      nowMs: Date.now(),
      async findStuck(olderThanIso, newerThanIso, limit) {
        const COLS = "id, user_id, created_at, caller_phone, caller_name, summary, escalated_to, emergency_escalated_at, emergency_dispatch_attempts";
        // deno-lint-ignore no-explicit-any
        const run = (extra: (q: any) => any) => extra(
          admin.from("calls").select(COLS)
            .eq("is_emergency", true)
            .is("emergency_escalation_completed_at", null)
            .lt("emergency_dispatch_attempts", SWEEP_MAX_ATTEMPTS)
            .lte("created_at", olderThanIso)
            .gte("created_at", newerThanIso),
        ).order("created_at", { ascending: true }).limit(limit);
        const [unclaimed, stale] = await Promise.all([
          // never picked up by escalate-emergency: not dispatched yet, or dispatched >90 s ago
          run((q) => q.is("emergency_escalated_at", null).or(`emergency_dispatched_at.is.null,emergency_dispatched_at.lt.${olderThanIso}`)),
          // picked up (claimed) more than 90 s ago but never finished: the process died mid-way
          run((q) => q.lt("emergency_escalated_at", olderThanIso)),
        ]);
        if (unclaimed.error) throw unclaimed.error;
        if (stale.error) throw stale.error;
        const seen = new Set<string>();
        const rows = [...(unclaimed.data ?? []), ...(stale.data ?? [])].filter((r: Record<string, unknown>) => !seen.has(String(r.id)) && !!seen.add(String(r.id)));
        rows.sort((x: Record<string, unknown>, y: Record<string, unknown>) => String(x.created_at ?? "").localeCompare(String(y.created_at ?? "")));
        return rows.slice(0, limit).map((r: Record<string, unknown>) => ({
          id: String(r.id), user_id: String(r.user_id),
          caller_phone: (r.caller_phone as string | null) ?? null, caller_name: (r.caller_name as string | null) ?? null,
          summary: (r.summary as string | null) ?? null, escalated_to: (r.escalated_to as string | null) ?? null,
          claimed: r.emergency_escalated_at != null,
          attempts: Number(r.emergency_dispatch_attempts ?? 0),
        })) as StuckCall[];
      },
      async bumpAttempt(c) {
        const { data, error } = await admin.from("calls").update({ emergency_dispatch_attempts: c.attempts + 1 })
          .eq("id", c.id).eq("user_id", c.user_id).eq("emergency_dispatch_attempts", c.attempts).select("id");
        if (error) throw error;
        return Array.isArray(data) && data.length > 0;
      },
      releaseClaim: (callId, userId) => dispatchDeps.release(callId, userId),
      dispatch: (p) => dispatchEmergencyEscalation(dispatchDeps, p),
    });
    console.log(JSON.stringify({ event: "emergency_escalation_sweep", ...summary }));
    return json({ ok: true, ...summary });
  } catch (err) {
    console.error(JSON.stringify({ event: "emergency_escalation_sweep_failed", error: err instanceof Error ? err.message : String(err) }));
    return json({ error: "Internal server error" }, 500);
  }
});
