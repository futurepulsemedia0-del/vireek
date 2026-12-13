// supabase/functions/_shared/notify/pushLedger.ts
//
// Idempotent, retry-aware delivery of ONE push to ONE target (a browser subscription or a native device token),
// backed by public.push_delivery_attempts (migration 20290403000001_instant_alerts.sql).
//
// Guarantees:
//   * the same (notification, target) is never sent twice by concurrent or repeated dispatches (atomic claim RPC);
//   * a transient failure (5xx, 429, timeout) is retried with backoff until the alert's TTL is used up;
//   * a ledger/RPC failure NEVER blocks delivery: if the table or RPC is missing (migration not applied yet) or errors,
//     the push is sent once without a ledger row, exactly like before this file existed. It never throws.
//
// No PII is stored or logged: ids, HTTP status and a short error code only.

import {
  classifyPushFailure,
  CLAIM_LEASE_SECONDS,
  MAX_DELIVERY_ATTEMPTS,
  outcomeForFailure,
  remainingTtlSeconds,
  type LedgerOutcome,
} from "./alertPolicy.ts";

/** The small slice of the supabase-js client this module uses (structural, so tests can fake it). */
export interface LedgerClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  from(table: string): {
    update(values: Record<string, unknown>): {
      eq(col: string, val: string): { eq(col: string, val: string): { eq(col: string, val: string): PromiseLike<{ error: { message?: string } | null }> } };
    };
  };
}

export interface LedgerNotification {
  id: string;
  user_id: string;
  type: string;
  created_at?: string | null;
}

export type LedgerChannel = "web" | "native";

/** What a provider send reports. `gone` = the target no longer exists (404/410/UNREGISTERED) and should be deleted by the caller. */
export type SendOutcome = { ok: true } | { ok: false; gone?: boolean; status?: number; code?: string };

export interface DeliveryResult {
  id: string;
  ok: boolean;
  pruned?: boolean;
  /** Not attempted: already sent, not yet due, or out of attempts. */
  skipped?: boolean;
  /** Failed transiently and scheduled for another attempt. */
  retry?: boolean;
}

export interface RunOptions {
  nowMs?: number;
  ttlSeconds: number;
}

type Claim = { kind: "claimed"; attempt: number } | { kind: "busy" } | { kind: "unavailable" };

async function claim(db: LedgerClient, n: LedgerNotification, channel: LedgerChannel, targetId: string): Promise<Claim> {
  try {
    const { data, error } = await db.rpc("claim_push_delivery", {
      p_notification_id: n.id,
      p_user_id: n.user_id,
      p_channel: channel,
      p_target_id: targetId,
      p_max_attempts: MAX_DELIVERY_ATTEMPTS,
      p_lease_seconds: CLAIM_LEASE_SECONDS,
    });
    if (error) return { kind: "unavailable" };
    return typeof data === "number" && data >= 1 ? { kind: "claimed", attempt: data } : { kind: "busy" };
  } catch {
    return { kind: "unavailable" };
  }
}

async function finish(
  db: LedgerClient,
  n: LedgerNotification,
  channel: LedgerChannel,
  targetId: string,
  outcome: LedgerOutcome,
  status: number | undefined,
  code: string | undefined,
  nowMs: number,
): Promise<void> {
  try {
    await db
      .from("push_delivery_attempts")
      .update({
        status: outcome.status,
        last_http_status: status ?? null,
        last_error: code ? code.slice(0, 64) : null,
        next_retry_at: outcome.retryInSeconds === null ? null : new Date(nowMs + outcome.retryInSeconds * 1000).toISOString(),
        updated_at: new Date(nowMs).toISOString(),
      })
      .eq("notification_id", n.id)
      .eq("channel", channel)
      .eq("target_id", targetId);
  } catch {
    /* ledger is best effort: the push itself already happened */
  }
}

/** Marks that a dispatch pass finished for this notification, so the orphan sweep does not pick it up again. Never throws. */
/** Slice of the supabase-js client used by markDispatched(). */
export interface DispatchClient {
  from(table: string): { update(values: Record<string, unknown>): { eq(col: string, val: string): PromiseLike<unknown> } };
}

export async function markDispatched(db: DispatchClient, notificationId: string): Promise<void> {
  try {
    await db.from("notifications").update({ push_dispatched_at: new Date().toISOString() }).eq("id", notificationId);
  } catch {
    /* column may not exist before the migration is applied */
  }
}

export async function deliverOnce(
  db: LedgerClient,
  n: LedgerNotification,
  channel: LedgerChannel,
  targetId: string,
  send: (remainingTtl: number) => Promise<SendOutcome>,
  opts: RunOptions,
): Promise<DeliveryResult> {
  const nowMs = opts.nowMs ?? Date.now();
  const remaining = remainingTtlSeconds(n.created_at, nowMs, opts.ttlSeconds);
  const c = await claim(db, n, channel, targetId);
  if (c.kind === "busy") return { id: targetId, ok: false, skipped: true };

  const attempt = c.kind === "claimed" ? c.attempt : 1;
  if (remaining <= 0) {
    // Stale alert: sending an "emergency call" that is over half an hour old does more harm than good.
    if (c.kind === "claimed") await finish(db, n, channel, targetId, { status: "failed", retryInSeconds: null }, undefined, "expired", nowMs);
    return { id: targetId, ok: false, skipped: true };
  }

  let result: SendOutcome;
  try {
    result = await send(remaining);
  } catch (e) {
    result = { ok: false, status: 0, code: e instanceof Error ? e.name : "exception" };
  }

  if (result.ok) {
    if (c.kind === "claimed") await finish(db, n, channel, targetId, { status: "sent", retryInSeconds: null }, 200, undefined, nowMs);
    return { id: targetId, ok: true };
  }

  const cls = classifyPushFailure(result.status, result.gone === true);
  if (c.kind === "unavailable") {
    // No ledger => no retry state to keep. Behave like the pre-ledger code.
    return { id: targetId, ok: false, pruned: cls === "gone" || undefined };
  }
  const outcome = outcomeForFailure(cls, attempt, remaining);
  await finish(db, n, channel, targetId, outcome, result.status, result.code, nowMs);
  return { id: targetId, ok: false, pruned: outcome.status === "pruned" || undefined, retry: outcome.status === "retry" || undefined };
}
