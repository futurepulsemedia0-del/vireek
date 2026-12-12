// supabase/functions/_shared/voicemail/triageRunner.ts
//
// Bounded, overlap-safe orchestration of one triage cron tick. All I/O is injected so the control flow (kill-switch,
// sealed tenants, retries, time budget) is unit-tested without Deno, a database or a model.

import {
  MAX_ATTEMPTS, errorClass, isSealedTranscript, isUsableTranscript, normalizeInsight, retryDelaySeconds,
  type VoicemailInsight,
} from "./insight.ts";

export interface ClaimedRow { callsId: string; userId: string; attempts: number }
export type SkipReason = "flag_off" | "too_short" | "sealed" | "budget_paused";

export interface TriageDeps {
  claim(limit: number): Promise<ClaimedRow[]>;
  loadCall(callsId: string, userId: string): Promise<{ transcript: string | null; isEmergency: boolean; isVoicemail: boolean } | null>;
  flagOn(userId: string): Promise<boolean>;
  /** Returns the model's raw output (text or object). May throw. */
  analyze(input: { userId: string; callsId: string; transcript: string }): Promise<unknown>;
  complete(callsId: string, insight: VoicemailInsight): Promise<boolean>;
  fail(callsId: string, error: string, retryAfterSeconds: number): Promise<void>;
  skip(callsId: string, reason: SkipReason): Promise<void>;
  now(): number;
  log(event: string, fields: Record<string, string | number | boolean>): void;
}

export interface TriageOptions { chunk: number; maxRows: number; budgetMs: number }
export interface TriageSummary {
  claimed: number; done: number; skipped: number; retried: number; failed: number; errors: number; stoppedByBudget: boolean;
}

export const DEFAULT_TRIAGE_OPTIONS: TriageOptions = { chunk: 5, maxRows: 25, budgetMs: 50_000 };

async function processRow(d: TriageDeps, row: ClaimedRow, out: TriageSummary): Promise<void> {
  try {
    const call = await d.loadCall(row.callsId, row.userId);
    if (!call || !call.isVoicemail) { await d.skip(row.callsId, "too_short"); out.skipped++; return; }
    if (!(await d.flagOn(row.userId))) { await d.skip(row.callsId, "flag_off"); out.skipped++; return; }          // kill-switch
    if (isSealedTranscript(call.transcript)) { await d.skip(row.callsId, "sealed"); out.skipped++; return; }    // plaintext never leaves
    if (!isUsableTranscript(call.transcript)) { await d.skip(row.callsId, "too_short"); out.skipped++; return; }

    let raw: unknown;
    try {
      raw = await d.analyze({ userId: row.userId, callsId: row.callsId, transcript: call.transcript });
    } catch (e) {
      const cls = errorClass(e);
      await d.fail(row.callsId, cls, retryDelaySeconds(row.attempts));
      if (row.attempts >= MAX_ATTEMPTS) out.failed++; else out.retried++;
      d.log("voicemail_triage_ai_error", { error: cls, attempts: row.attempts });
      return;
    }

    const insight = normalizeInsight(raw, { emergencyFlag: call.isEmergency });
    if (!insight) {
      await d.fail(row.callsId, "invalid_output", retryDelaySeconds(row.attempts));
      if (row.attempts >= MAX_ATTEMPTS) out.failed++; else out.retried++;
      d.log("voicemail_triage_invalid_output", { attempts: row.attempts });
      return;
    }
    if (await d.complete(row.callsId, insight)) out.done++; else out.skipped++;   // false: no longer pending (raced) - harmless
  } catch (e) {
    out.errors++;                                                                  // infrastructure error on ONE row never aborts the tick
    d.log("voicemail_triage_row_error", { error: errorClass(e) });
  }
}

export async function runTriageBatch(d: TriageDeps, options: Partial<TriageOptions> = {}): Promise<TriageSummary> {
  const o = { ...DEFAULT_TRIAGE_OPTIONS, ...options };
  const out: TriageSummary = { claimed: 0, done: 0, skipped: 0, retried: 0, failed: 0, errors: 0, stoppedByBudget: false };
  const started = d.now();

  while (out.claimed < o.maxRows) {
    if (d.now() - started >= o.budgetMs) { out.stoppedByBudget = true; break; }   // un-claimed rows stay pending: no attempt is burned
    const rows = await d.claim(Math.min(o.chunk, o.maxRows - out.claimed));      // a failing claim throws -> the cron call fails loudly
    if (rows.length === 0) break;
    out.claimed += rows.length;
    await Promise.all(rows.map((r) => processRow(d, r, out)));
  }
  d.log("voicemail_triage_tick", { ...out });
  return out;
}
