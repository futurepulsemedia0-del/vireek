// supabase/functions/_shared/emergency/escalationSweep.ts
//
// Recovery for emergencies that were flagged but never escalated (process died between the claim and the page, or the
// dispatch failed). Bounded: at most SWEEP_LIMIT calls per run, SWEEP_MAX_ATTEMPTS attempts per call, only calls
// flagged in the last hour. Two overlapping runs cannot both process a call (optimistic attempt counter) and the
// receiver (escalate-emergency) is itself idempotent. Pure orchestration; all I/O is injected.

import type { DispatchResult, EscalationPayload } from "./escalationDispatch.ts";

export const SWEEP_MIN_AGE_MS = 90_000;
export const SWEEP_MAX_AGE_MS = 3_600_000;
export const SWEEP_MAX_ATTEMPTS = 3;
export const SWEEP_LIMIT = 20;

export interface StuckCall {
  id: string;
  user_id: string;
  caller_phone: string | null;
  caller_name: string | null;
  summary: string | null;
  escalated_to: string | null;
  /** escalate-emergency already started (claimed) but never finished: re-run with force. */
  claimed: boolean;
  attempts: number;
}

export interface SweepDeps {
  nowMs: number;
  findStuck(olderThanIso: string, newerThanIso: string, limit: number): Promise<StuckCall[]>;
  /** Optimistic: true only if attempts still equals c.attempts (this run owns the row). */
  bumpAttempt(c: StuckCall): Promise<boolean>;
  releaseClaim(callId: string, userId: string): Promise<void>;
  dispatch(payload: EscalationPayload): Promise<DispatchResult>;
}

export interface SweepSummary {
  scanned: number;
  dispatched: number;
  exhausted: number;
  lostRace: number;
  failed: number;
}

export async function runEscalationSweep(d: SweepDeps): Promise<SweepSummary> {
  const s: SweepSummary = { scanned: 0, dispatched: 0, exhausted: 0, lostRace: 0, failed: 0 };
  const rows = await d.findStuck(new Date(d.nowMs - SWEEP_MIN_AGE_MS).toISOString(), new Date(d.nowMs - SWEEP_MAX_AGE_MS).toISOString(), SWEEP_LIMIT);
  for (const c of rows.slice(0, SWEEP_LIMIT)) {
    s.scanned++;
    try {
      if (c.attempts >= SWEEP_MAX_ATTEMPTS) { s.exhausted++; continue; }
      if (!(await d.bumpAttempt(c))) { s.lostRace++; continue; }
      await d.releaseClaim(c.id, c.user_id);
      const r = await d.dispatch({
        call_id: c.id,
        user_id: c.user_id,
        ...(c.caller_phone ? { caller_phone: c.caller_phone } : {}),
        ...(c.caller_name ? { caller_name: c.caller_name } : {}),
        ...(c.summary ? { summary: c.summary, issue_description: c.summary } : {}),
        ...(c.escalated_to ? { contact_phone: c.escalated_to } : {}),
        ...(c.claimed ? { force: true } : {}),
      });
      if (r === "sent") s.dispatched++;
      else if (r === "already_dispatched") s.lostRace++;
      else s.failed++;
    } catch {
      s.failed++;
    }
  }
  return s;
}
