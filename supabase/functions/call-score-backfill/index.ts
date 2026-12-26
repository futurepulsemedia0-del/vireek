// supabase/functions/call-score-backfill/index.ts
//
// Cron sweep that guarantees "every call with a transcript gets a score". The webhook scores inline;
// this picks up whatever it missed (AI error, timeout, budget pause) with bounded retries and backoff.
//   POST {} | { "limit": 1-20, "lookbackDays": 1-30 }
// Auth: X-Cron-Secret == CRON_SECRET, or Bearer == service role key. Nothing else is accepted.
// Kill-switch: set the secret CALL_SCORING_BACKFILL=off.
// Service role (RLS bypassed): every write is keyed by the claimed call id and only fills rows whose call_score is still NULL.
// Logs counts and call ids only - never transcripts or phone numbers.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { checkSharedSecret } from "../_shared/http/core.ts";
import { getFeatureGate } from "../_shared/ai-transparency/gate.ts";
import { analyzeTranscript } from "../_shared/call-scoring/analyze.ts";
import {
  CALL_SCORING_VERSION, MAX_SCORE_ATTEMPTS, backoffMinutes, isSealedTranscript,
} from "../_shared/call-scoring/normalize.ts";

const CONCURRENCY = 3;
const BUDGET_MS = 100_000;
const BUDGET_PAUSE_HOURS = 6;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

interface Claimed { id: string; user_id: string; transcript: string; summary: string | null; attempts: number }
type Result = "scored" | "skipped" | "retry" | "failed" | "paused";

async function finish(admin: SupabaseClient, id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await admin.from("calls").update({ ...patch, score_locked_at: null }).eq("id", id).is("call_score", null);
  if (error) console.error("[call-score-backfill] update failed", id, error.code ?? "unknown");
}

async function processOne(admin: SupabaseClient, row: Claimed): Promise<Result> {
  if (isSealedTranscript(row.transcript)) {
    await finish(admin, row.id, { score_status: "skipped", score_error: "sealed_transcript" });
    return "skipped";
  }

  const out = await analyzeTranscript(row.transcript, row.summary, { accountId: row.user_id, source: "call_score_backfill" });

  if (out.ok) {
    const { memory_facts: _unused, ...fields } = out.data; // memory facts need the caller's number; only the live webhook has it
    const gate = await getFeatureGate(admin, row.user_id, "ai_call_sentiment_text").catch(() => ({ allowed: false }));
    if (!gate.allowed) delete (fields as Record<string, unknown>).sentiment; // same gate as the webhook
    await finish(admin, row.id, { ...fields, score_rubric_version: CALL_SCORING_VERSION, score_attempts: row.attempts + 1 });
    return "scored";
  }

  if (out.reason === "too_short") {
    await finish(admin, row.id, { score_status: "skipped", score_error: "too_short" });
    return "skipped";
  }
  if (out.reason === "budget") {
    // Account hit its AI budget: wait, and do not burn an attempt.
    await finish(admin, row.id, {
      score_status: "pending_retry", score_error: "budget",
      score_next_attempt_at: new Date(Date.now() + BUDGET_PAUSE_HOURS * 3_600_000).toISOString(),
    });
    return "paused";
  }

  const attempts = row.attempts + 1;
  if (attempts >= MAX_SCORE_ATTEMPTS) {
    await finish(admin, row.id, { score_status: "failed", score_error: out.reason, score_attempts: attempts });
    return "failed";
  }
  await finish(admin, row.id, {
    score_status: "pending_retry", score_error: out.reason, score_attempts: attempts,
    score_next_attempt_at: new Date(Date.now() + backoffMinutes(attempts) * 60_000).toISOString(),
  });
  return "retry";
}

async function release(admin: SupabaseClient, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await admin.from("calls").update({ score_status: null, score_locked_at: null }).in("id", ids).eq("score_status", "scoring").is("call_score", null);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const secret = Deno.env.get("CRON_SECRET") ?? "";
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const provided = req.headers.get("x-cron-secret") ?? "";
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const authorized = checkSharedSecret(secret, provided) || checkSharedSecret(service, bearer);
  if (!authorized) return json({ error: "Unauthorized." }, 401);

  if ((Deno.env.get("CALL_SCORING_BACKFILL") ?? "").toLowerCase() === "off") return json({ paused: true });

  let body: { limit?: unknown; lookbackDays?: unknown } = {};
  try { body = await req.json(); } catch { /* empty body is fine */ }
  const limit = Math.min(20, Math.max(1, Math.floor(Number(body.limit)) || 10));
  const lookbackDays = Math.min(30, Math.max(1, Math.floor(Number(body.lookbackDays)) || 7));

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", service, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("claim_calls_for_scoring", { p_limit: limit, p_lookback_days: lookbackDays });
  if (error) {
    console.error("[call-score-backfill] claim failed", error.code ?? "unknown");
    return json({ error: "Could not claim calls." }, 500);
  }

  const rows = (data ?? []) as Claimed[];
  const tally: Record<Result, number> = { scored: 0, skipped: 0, retry: 0, failed: 0, paused: 0 };
  const started = Date.now();
  let index = 0;
  for (; index < rows.length; index += CONCURRENCY) {
    if (Date.now() - started > BUDGET_MS) break;
    const settled = await Promise.allSettled(rows.slice(index, index + CONCURRENCY).map((r) => processOne(admin, r)));
    settled.forEach((s, i) => {
      if (s.status === "fulfilled") tally[s.value]++;
      else {
        tally.retry++;
        console.error("[call-score-backfill] unexpected failure", rows[index + i].id);
      }
    });
  }
  await release(admin, rows.slice(index).map((r) => r.id)); // out of time: hand them back immediately

  console.log(JSON.stringify({ event: "call_score_backfill", claimed: rows.length, ...tally, released: Math.max(0, rows.length - index) }));
  return json({ claimed: rows.length, ...tally });
});
