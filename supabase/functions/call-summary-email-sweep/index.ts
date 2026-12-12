// supabase/functions/call-summary-email-sweep/index.ts
//
// Cron entry point of the "call summary email" feature. A DB trigger (20290404000000_call_summary_email.sql) puts ONE
// row per finished call into call_summary_emails; this function claims due rows (lease + SKIP LOCKED, so overlapping
// runs never take the same row), builds the email and sends it to the account owner (and, if the owner opted in,
// to active team members of the same account). All decisions live in _shared/call-summary-email (unit-tested).
//
// DEPLOYMENT (order: migrations -> deploy -> secrets -> cron -> flag):
//   supabase functions deploy call-summary-email-sweep --no-verify-jwt
//   supabase secrets set CRON_SECRET=<long random value>            (already set if other crons exist)
//   RESEND_API_KEY / RESEND_FROM_EMAIL / SITE_URL: same values the notification functions use.
//   First rollout:  supabase secrets set CALL_SUMMARY_EMAIL_DRY_RUN=true   (logs + marks rows skipped/dry_run, sends nothing)
//   Call it EVERY MINUTE from the external cron with header  X-Cron-Secret: <CRON_SECRET>
//   Then turn flag `call_summary_email` on for one tenant (feature_flag_overrides), check, and unset the dry-run secret.
// Kill switch: turn the flag off; queued rows are skipped with reason flag_off.
// Fails CLOSED without CRON_SECRET. Work per run is bounded (25 rows, 45 s budget, 10 s per send).
// Flood protection: max 30 emails/hour/account (emergencies up to 100); the excess is deferred 10 min, not dropped.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { requireCronAuth } from "../_shared/http/cronAuth.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { DEFAULT_SWEEP_LIMITS, processRow, type FinishPatch, type OutboxRow, type Ports } from "../_shared/call-summary-email/sweep.ts";
import type { CallSummaryCall, CallSummaryPrefs } from "../_shared/call-summary-email/compose.ts";

const BATCH = 25;
const BUDGET_MS = 45_000;
const SEND_TIMEOUT_MS = 10_000;
const MAX_ATTEMPTS = 5;
const JSON_HEADERS = { "Content-Type": "application/json" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function log(event: string, data: Record<string, unknown>): void {
  // ids and counters only: never addresses, names, phone numbers or summaries
  console.log(JSON.stringify({ event, fn: "call-summary-email-sweep", ...data }));
}

function withTimeout<T>(p: Promise<T>, ms: number, onTimeout: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const t = setTimeout(() => resolve(onTimeout), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(onTimeout); });
  });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const auth = requireCronAuth(req, { fn: "call-summary-email-sweep" });
  if (!auth.ok) return auth.response;

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) {
    console.error("call-summary-email-sweep: Supabase credentials are not configured");
    return json({ error: "Not configured" }, 500);
  }
  const admin = createClient(url, key, { auth: { persistSession: false } });

  const settings = {
    siteUrl: (Deno.env.get("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, ""),
    dryRun: Deno.env.get("CALL_SUMMARY_EMAIL_DRY_RUN") === "true",
    maxAttempts: MAX_ATTEMPTS,
    ...DEFAULT_SWEEP_LIMITS,
  };

  const ports: Ports = {
    async flagOn(userId) {
      const { data, error } = await admin.rpc("flag_evaluate", { p_key: "call_summary_email", p_tenant: userId });
      if (error) throw new Error(`flag_evaluate failed: ${error.message}`);
      return data === true;
    },
    async loadCall(userId, callId) {
      const { data, error } = await admin
        .from("calls")
        .select("id, caller_name, caller_phone, call_datetime, duration_seconds, summary, status, is_emergency")
        .eq("id", callId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`load call failed: ${error.message}`);
      if (!data) return null;
      return { ...data, is_emergency: data.is_emergency === true } as CallSummaryCall;
    },
    async loadPrefs(userId) {
      const { data, error } = await admin
        .from("call_summary_email_prefs")
        .select("enabled, include_team, min_duration_seconds, skip_spam, include_caller_phone")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`load prefs failed: ${error.message}`);
      return (data as Partial<CallSummaryPrefs> | null) ?? null;
    },
    async loadOwner(userId) {
      const { data, error } = await admin
        .from("profiles")
        .select("email, company_name, preferred_language")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(`load owner failed: ${error.message}`);
      return data ?? null;
    },
    async loadTimeZone(userId) {
      const { data, error } = await admin.from("business_regional_settings").select("time_zone").eq("user_id", userId).maybeSingle();
      if (error) return null; // a missing zone only means the email shows UTC; it must not block the send
      return (data as { time_zone: string | null } | null)?.time_zone ?? null;
    },
    async recentSentCount(userId, sinceIso) {
      const { count, error } = await admin
        .from("call_summary_emails")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", "sent")
        .gte("sent_at", sinceIso);
      if (error) throw new Error(`recent count failed: ${error.message}`);
      return count ?? 0;
    },
    async loadTeamEmails(userId) {
      const { data, error } = await admin
        .from("team_members")
        .select("member_email")
        .eq("account_owner_id", userId)
        .eq("invite_status", "active")
        .limit(10);
      if (error) throw new Error(`load team failed: ${error.message}`);
      return (data ?? []).map((r: { member_email: string | null }) => r.member_email ?? "").filter(Boolean);
    },
    send(to, subject, html, text) {
      return withTimeout(sendEmail(to, subject, html, text), SEND_TIMEOUT_MS, { ok: false, error: "send timed out" });
    },
    async finish(id: string, patch: FinishPatch) {
      const { error } = await admin
        .from("call_summary_emails")
        .update({ ...patch, lease_until: null, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "sending"); // a row whose lease was re-claimed by another run is left alone
      if (error) console.error(JSON.stringify({ event: "call_summary_email_finish_failed", id, error: error.message }));
    },
    now: () => Date.now(),
    log,
  };

  const started = Date.now();
  const counts = { claimed: 0, sent: 0, skipped: 0, failed: 0, dead: 0, deferred: 0, released: 0 };

  const { data: claimed, error: claimError } = await admin.rpc("claim_call_summary_emails", { p_limit: BATCH });
  if (claimError) {
    console.error("claim_call_summary_emails failed", claimError.message);
    return json({ error: "Claim failed" }, 500);
  }
  const rows = (claimed ?? []) as OutboxRow[];
  counts.claimed = rows.length;

  for (const row of rows) {
    if (Date.now() - started > BUDGET_MS) {
      // Out of time: hand the row back untouched (attempt not counted) instead of letting its lease expire.
      const { error } = await admin
        .from("call_summary_emails")
        .update({ status: "pending", attempts: Math.max(0, row.attempts - 1), lease_until: null, next_attempt_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("status", "sending");
      if (error) console.error(JSON.stringify({ event: "call_summary_email_release_failed", id: row.id, error: error.message }));
      counts.released += 1;
      continue;
    }
    const outcome = await processRow({ id: row.id, user_id: row.user_id, call_id: row.call_id, attempts: row.attempts, created_at: row.created_at }, ports, settings);
    counts[outcome] += 1;
  }

  // Retention: finished rows older than 90 days are removed (every 15th minute, bounded to 1000 rows per call).
  if (new Date().getUTCMinutes() % 15 === 0) {
    const { error } = await admin.rpc("purge_call_summary_emails", { p_days: 90 });
    if (error) console.error(JSON.stringify({ event: "call_summary_email_purge_failed", error: error.message }));
  }

  log("call_summary_email_sweep_done", { ...counts, dry_run: settings.dryRun, ms: Date.now() - started });
  return json(counts);
});
