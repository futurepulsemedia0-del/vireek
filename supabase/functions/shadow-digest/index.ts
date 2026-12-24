// supabase/functions/shadow-digest/index.ts
//
// Day 1 / 3 / 7 progress emails for Shadow Mode. Scheduler only (suggested: hourly):
//   POST with header x-shadow-cron-secret = SHADOW_CRON_SECRET.
// Recipient is ALWAYS the account owner's own email. This function never contacts a caller.
// Each digest is claimed atomically BEFORE sending (digests_sent), so overlapping runs cannot double-send;
// if the send fails the claim is released and the next run retries.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SHADOW_CRON_SECRET, RESEND_API_KEY, RESEND_FROM_EMAIL (opt), SITE_URL (opt).

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { timingSafeEqualStr } from "../_shared/voice-hardening/webhookAuth.ts";
import { computeReportPayload, loadBusinessCtx, type TrialRow } from "../_shared/shadow/runtime.ts";
import { DIGEST_MAX_ATTEMPTS } from "../_shared/shadow/digest.ts";
import { runDigest, type DigestPorts, type DigestTrial } from "../_shared/shadow/digestRun.ts";
import { mailFetch } from "../_shared/mail/sender.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Shadow-Cron-Secret" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function sendMail(to: string, subject: string, html: string, text: string): Promise<{ ok: boolean; error?: string }> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return { ok: false, error: "missing RESEND_API_KEY" };
  const from = Deno.env.get("RESEND_FROM_EMAIL") || "Vireek <onboarding@resend.dev>";
  try {
    const res = await mailFetch("shadow-digest", "https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    return res.ok ? { ok: true } : { ok: false, error: (await res.text()).slice(0, 300) };
  } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const secret = Deno.env.get("SHADOW_CRON_SECRET") ?? "";
  const provided = req.headers.get("x-shadow-cron-secret") ?? "";
  if (!secret || !timingSafeEqualStr(provided, secret)) return json({ error: "Forbidden." }, 403);

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
  const nowIso = new Date().toISOString();
  const site = (Deno.env.get("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, "");
  const rows = new Map<string, TrialRow>();
  const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;

  const ports: DigestPorts = {
    async listCandidates(now, limit) {
      // Only trials that still owe an email, not backed off, not over the attempt cap; oldest first.
      const { data, error } = await admin.from("shadow_trials").select("*")
        .in("status", ["active", "completed"])
        .not("digests_sent", "cs", "{1,3,7}")
        .lt("digest_attempts", DIGEST_MAX_ATTEMPTS)
        .or(`digest_retry_at.is.null,digest_retry_at.lte.${now}`)
        .order("started_at", { ascending: true }).limit(limit);
      if (error) throw new Error(`candidate query failed: ${error.message}`);
      const list = (data ?? []) as TrialRow[];
      for (const r of list) rows.set(r.id, r);
      return list as unknown as DigestTrial[];
    },
    async reportReady(trialId) {
      const { data } = await admin.from("shadow_reports").select("trial_id").eq("trial_id", trialId).maybeSingle();
      return !!data;
    },
    async claim(trialId, day, supersede) {
      const { data, error } = await admin.rpc("shadow_digest_claim", { p_trial: trialId, p_day: day, p_supersede: supersede });
      if (error) throw new Error(`claim failed: ${error.message}`);
      return data === true;
    },
    async settle(trialId, day, ok) {
      const { error } = await admin.rpc("shadow_digest_settle", { p_trial: trialId, p_day: day, p_ok: ok });
      if (error) throw new Error(`settle failed: ${error.message}`);
    },
    async loadRecipient(userId) {
      const { data } = await admin.from("profiles").select("email, preferred_language").eq("id", userId).maybeSingle();
      const email = typeof data?.email === "string" ? data.email.trim() : "";
      return EMAIL_RE.test(email) && email.length <= 254 ? { email, language: (data?.preferred_language as string | null) ?? null } : null;
    },
    async loadContent(t, now) {
      const row = rows.get(t.id);
      if (!row) throw new Error("trial row missing");
      const [p, biz] = await Promise.all([computeReportPayload(admin, row, now), loadBusinessCtx(admin, row.user_id)]);
      const e = p.estimate;
      return {
        assistantName: biz.assistantName,
        counts: { callsSeen: p.counts.callsSeen, unanswered: p.counts.unanswered, afterHours: p.counts.afterHours, emergencies: p.counts.emergencies, capturable: p.counts.capturable },
        estimate: e.reason === "ok" && typeof e.lowCents === "number" && typeof e.highCents === "number" ? { lowCents: e.lowCents, highCents: e.highCents } : null,
      };
    },
    send: (to, m) => sendMail(to, m.subject, m.html, m.text),
    async log(kind, t, detail) {
      await admin.from("shadow_events").insert({ user_id: t.user_id, trial_id: t.id, kind, detail });
    },
    nowMs: () => Date.now(),
  };

  try {
    const result = await runDigest(ports, nowIso, site);
    return json({ ok: true, ...result });
  } catch (e) {
    console.error("shadow-digest failed", e instanceof Error ? e.message.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]") : "error");
    return json({ error: "Digest run failed." }, 502);
  }
});
