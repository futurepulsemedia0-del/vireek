// supabase/functions/_shared/shadow/digestRun.ts
//
// Orchestration of one shadow-digest tick, with every side effect behind an injected port so the whole
// state machine (claim -> send -> settle, retries, skips) is unit-tested without a database or network.
// The edge function wires the real ports. This module imports no telephony / SMS / dispatch code and
// never contacts a caller: the only recipient is the account owner's own address (ports.loadRecipient).

import { scrubForLog } from "../email-kit/notification.ts";
import type { RenderedEmail } from "../email-kit/layout.ts";
import { buildDigestEmail, planDigest, type DigestCounts, type DigestDay } from "./digest.ts";

export interface DigestTrial { id: string; user_id: string; status: string; started_at: string; digests_sent: number[] }
export interface DigestPorts {
  /** Trials that still owe an email, oldest first, already filtered for back-off / attempt cap, bounded. */
  listCandidates(nowIso: string, limit: number): Promise<DigestTrial[]>;
  reportReady(trialId: string): Promise<boolean>;
  claim(trialId: string, day: DigestDay, supersede: DigestDay[]): Promise<boolean>;
  settle(trialId: string, day: DigestDay, ok: boolean): Promise<void>;
  loadRecipient(userId: string): Promise<{ email: string; language: string | null } | null>;
  loadContent(t: DigestTrial, nowIso: string): Promise<{ assistantName: string; counts: DigestCounts; estimate: { lowCents: number; highCents: number } | null }>;
  send(to: string, mail: RenderedEmail): Promise<{ ok: boolean; error?: string }>;
  log(kind: "digest_sent" | "digest_failed" | "digest_skipped", t: DigestTrial, detail: Record<string, unknown>): Promise<void>;
  nowMs(): number;
}
export interface DigestRunResult { examined: number; sent: number; failed: number; skipped: number; stoppedEarly: boolean }

export const DIGEST_MAX_TRIALS_PER_TICK = 100;
export const DIGEST_TICK_BUDGET_MS = 45_000;

export async function runDigest(p: DigestPorts, nowIso: string, siteUrl: string): Promise<DigestRunResult> {
  const out: DigestRunResult = { examined: 0, sent: 0, failed: 0, skipped: 0, stoppedEarly: false };
  const started = p.nowMs();
  const trials = await p.listCandidates(nowIso, DIGEST_MAX_TRIALS_PER_TICK);
  for (const t of trials) {
    if (p.nowMs() - started > DIGEST_TICK_BUDGET_MS) { out.stoppedEarly = true; break; }
    out.examined++;
    let day: DigestDay | null = null;
    let claimed = false;
    let delivered = false;
    try {
      const ready = t.status === "completed" && !(t.digests_sent ?? []).includes(7) ? await p.reportReady(t.id) : false;
      const plan = planDigest(t.started_at, nowIso, t.digests_sent ?? [], t.status, ready);
      if (!plan) continue;
      day = plan.send;
      claimed = await p.claim(t.id, day, plan.supersede);
      if (!claimed) continue; // another run owns it
      const rcpt = await p.loadRecipient(t.user_id);
      if (!rcpt) {
        // No address on file: not retryable by this job. Keep the claim (no hourly churn) and leave an audit row.
        out.skipped++;
        await p.log("digest_skipped", t, { day, reason: "no_recipient" });
        continue;
      }
      const c = await p.loadContent(t, nowIso);
      const mail = buildDigestEmail({ day, locale: rcpt.language, assistantName: c.assistantName, counts: c.counts, estimate: day === 7 ? c.estimate : null, siteUrl });
      const r = await p.send(rcpt.email, mail);
      if (!r.ok) throw new Error(r.error ?? "send failed");
      delivered = true; // from here a bookkeeping error must NOT release the claim (would re-send)
      out.sent++;
      await p.settle(t.id, day, true);
      await p.log("digest_sent", t, { day, lang: mail.lang });
    } catch (e) {
      const msg = scrubForLog(e instanceof Error ? e.message : String(e)).slice(0, 200);
      if (delivered) { console.error("shadow-digest bookkeeping failed after delivery", msg); continue; }
      out.failed++;
      if (claimed && day) { try { await p.settle(t.id, day, false); } catch { /* next tick retries via back-off columns */ } }
      try { await p.log("digest_failed", t, { day, error: msg }); } catch { /* audit best effort */ }
    }
  }
  return out;
}
