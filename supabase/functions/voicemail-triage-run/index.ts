// supabase/functions/voicemail-triage-run/index.ts
//
// Cron worker for voicemail AI triage. Each tick claims a small, leased batch of pending rows from
// voicemail_insights (SKIP LOCKED: overlapping ticks never share a row), asks the AI Router (task `voicemail_triage`)
// for a summary / urgency / intent / callback flag, validates the output, and stores it. It only produces display
// metadata: it never messages the caller, dispatches, books, or edits customer records.
//
// Safety contract
//   - Auth: fail-closed CRON_SECRET (x-cron-secret header). Without the secret configured it refuses to run.
//   - Kill-switch: feature flag `voicemail_ai_triage` is evaluated per tenant at processing time; OFF => row skipped, model never called.
//   - Sealed tenants: transcripts stored as `sealed://…` are never read by a model (skipped as `sealed`).
//   - Bounded: <= 25 rows and ~50 s per tick; claim chunks of 5; at most 5 attempts per row with backoff.
//   - Untrusted output: normalised to enums / length caps (_shared/voicemail/insight.ts); calls.is_emergency is an urgency floor.
//   - Logs carry counts and error classes only (no transcripts, summaries or phone numbers).
//
// DEPLOY:   supabase functions deploy voicemail-triage-run --no-verify-jwt
// SECRET:   supabase secrets set CRON_SECRET=<long random value>      (already used by the other cron functions)
// SCHEDULE: POST every minute from the same external cron as callback-promise-sweep, header  X-Cron-Secret: <CRON_SECRET>

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { askVireekAi } from "../_shared/ai-core/index.ts";
import { requireCronAuth } from "../_shared/http/cronAuth.ts";
import { buildTriageMessage, errorClass } from "../_shared/voicemail/insight.ts";
import { runTriageBatch, type TriageDeps } from "../_shared/voicemail/triageRunner.ts";

const FN = "voicemail-triage-run";
const JSON_HEADERS = { "Content-Type": "application/json" };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const auth = requireCronAuth(req, { fn: FN });
  if (!auth.ok) return auth.response;

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Server misconfigured" }, 500);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const flagCache = new Map<string, Promise<boolean>>();

  const deps: TriageDeps = {
    async claim(limit) {
      const { data, error } = await admin.rpc("voicemail_insight_claim", { p_limit: limit, p_lease_seconds: 300 });
      if (error) throw new Error(`claim failed: ${error.code ?? "rpc"}`);
      const rows = Array.isArray(data) ? data : [];
      return rows.map((r: { calls_id: string; user_id: string; attempts: number }) => ({ callsId: r.calls_id, userId: r.user_id, attempts: r.attempts }));
    },

    async loadCall(callsId, userId) {
      const { data, error } = await admin
        .from("calls")
        .select("transcript, is_emergency, is_voicemail")
        .eq("id", callsId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`load failed: ${error.code ?? "db"}`);
      if (!data) return null;
      return { transcript: data.transcript ?? null, isEmergency: data.is_emergency === true, isVoicemail: data.is_voicemail === true };
    },

    flagOn(userId) {
      let p = flagCache.get(userId);
      if (!p) {
        p = (async () => {
          const { data, error } = await admin.rpc("flag_evaluate", { p_key: "voicemail_ai_triage", p_tenant: userId });
          if (error) throw new Error(`flag failed: ${error.code ?? "rpc"}`);   // unknown != off: leave the row for a retry
          return data === true;
        })();
        flagCache.set(userId, p);
      }
      return p;
    },

    async analyze({ userId, transcript }) {
      const result = await askVireekAi({
        task: "voicemail_triage",
        jsonMode: true,
        maxTokens: 350,
        temperature: 0.1,
        timeoutMs: 20_000,
        skipKnowledgeBrief: true,
        accountId: userId,
        source: FN,
        security: { userId, agentSource: FN, dataDomains: ["recordings", "customers"], externalSend: false, writes: false },
        messages: [{ role: "user", content: buildTriageMessage(transcript) }],
      });
      return result.text;
    },

    async complete(callsId, i) {
      const { data, error } = await admin.rpc("voicemail_insight_complete", {
        p_calls_id: callsId, p_summary: i.summary, p_urgency: i.urgency, p_intent: i.intent,
        p_callback: i.callbackRequested, p_language: i.language,
      });
      if (error) throw new Error(`complete failed: ${error.code ?? "rpc"}`);
      return data === true;
    },

    async fail(callsId, error, retryAfterSeconds) {
      const { error: e } = await admin.rpc("voicemail_insight_fail", { p_calls_id: callsId, p_error: error, p_retry_after_seconds: retryAfterSeconds });
      if (e) throw new Error(`fail failed: ${e.code ?? "rpc"}`);
    },

    async skip(callsId, reason) {
      const { error } = await admin.rpc("voicemail_insight_skip", { p_calls_id: callsId, p_reason: reason });
      if (error) throw new Error(`skip failed: ${error.code ?? "rpc"}`);
    },

    now: () => Date.now(),
    log: (event, fields) => console.log(JSON.stringify({ event, fn: FN, ...fields })),
  };

  try {
    const summary = await runTriageBatch(deps);
    return json({ ok: true, ...summary });
  } catch (e) {
    console.error(JSON.stringify({ event: "voicemail_triage_tick_failed", fn: FN, error: errorClass(e) }));
    return json({ error: "Internal error" }, 500);
  }
});
