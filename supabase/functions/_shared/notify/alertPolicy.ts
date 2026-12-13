// supabase/functions/_shared/notify/alertPolicy.ts
//
// Pure delivery policy for instant alerts (emergency call, missed call, new lead and every other
// notification type): provider TTL, Web Push urgency, whether a notification gets its own tag, and the
// retry schedule. No I/O, no Deno APIs, so it is unit tested with node:test (alertPolicy.test.mjs).
// The sound/tier decision itself stays in soundTiers.ts; this file only adds what happens AFTER the tier is known.

import { tierFor, type SoundTier } from "./soundTiers.ts";

export type WebUrgency = "very-low" | "low" | "normal" | "high";

export interface AlertPolicy {
  /** How long a push provider may hold an undelivered message. Past this the alert is stale and is not retried. */
  ttlSeconds: number;
  webUrgency: WebUrgency;
  /** true = tag is the notification id, so two alerts of the same type never replace each other on the device. */
  uniqueTag: boolean;
}

export const POLICY_BY_TIER: Readonly<Record<SoundTier, AlertPolicy>> = {
  emergency: { ttlSeconds: 1_800, webUrgency: "high", uniqueTag: true },
  alert: { ttlSeconds: 14_400, webUrgency: "high", uniqueTag: true },
  normal: { ttlSeconds: 43_200, webUrgency: "normal", uniqueTag: false },
  message: { ttlSeconds: 43_200, webUrgency: "normal", uniqueTag: false },
  quiet: { ttlSeconds: 86_400, webUrgency: "low", uniqueTag: false },
};

/** Types that sit in the "normal" tier but are individually actionable, so each one keeps its own tag. */
const UNIQUE_TAG_TYPES: ReadonlySet<string> = new Set(["new_lead"]);

export function policyFor(type: string): AlertPolicy {
  const base = POLICY_BY_TIER[tierFor(type)];
  return UNIQUE_TAG_TYPES.has(String(type ?? "").toLowerCase()) ? { ...base, uniqueTag: true } : base;
}

export interface TagInput {
  id: string;
  type: string;
  recipient_id?: string | null;
}

/** Person-addressed notifications always keep their own tag (existing rule); alert-class types now do too. */
export function pushTagFor(n: TagInput): string {
  if (n.recipient_id) return n.id;
  return policyFor(n.type).uniqueTag ? n.id : n.type;
}

/** Seconds left before the alert is stale, never negative. An unparsable timestamp counts as "just created". */
export function remainingTtlSeconds(createdAt: string | null | undefined, nowMs: number, ttlSeconds: number): number {
  const created = createdAt ? Date.parse(createdAt) : NaN;
  if (!Number.isFinite(created)) return ttlSeconds;
  return Math.max(0, Math.min(ttlSeconds, Math.floor(ttlSeconds - (nowMs - created) / 1000)));
}

export function isExpired(createdAt: string | null | undefined, nowMs: number, ttlSeconds: number): boolean {
  return remainingTtlSeconds(createdAt, nowMs, ttlSeconds) <= 0;
}

/** Options object for web-push's sendNotification(). TTL is the REMAINING lifetime so retries never extend an alert. */
export function webPushOptions(type: string, remainingTtl: number): { TTL: number; urgency: WebUrgency } {
  return { TTL: Math.max(1, Math.floor(remainingTtl)), urgency: policyFor(type).webUrgency };
}

// ---------------------------------------------------------------- retry

/** First attempt + 4 retries. Keep in sync with p_max_attempts in claim_push_delivery()/push_delivery_due(). */
export const MAX_DELIVERY_ATTEMPTS = 5;
export const RETRY_DELAYS_SECONDS: readonly number[] = [30, 120, 600, 1_800];
/** Lease a claimed attempt holds; a crashed run is picked up again after this. */
export const CLAIM_LEASE_SECONDS = 120;

/** Delay before the next attempt, given how many attempts were already made (>= 1). null = give up. */
export function retryDelaySeconds(attemptsMade: number): number | null {
  if (!Number.isInteger(attemptsMade) || attemptsMade < 1 || attemptsMade >= MAX_DELIVERY_ATTEMPTS) return null;
  return RETRY_DELAYS_SECONDS[attemptsMade - 1] ?? null;
}

export type FailureClass = "retry" | "permanent" | "gone";

/** status: HTTP status from the provider, 0/undefined = network error or timeout. */
export function classifyPushFailure(status: number | undefined, gone = false): FailureClass {
  if (gone || status === 404 || status === 410) return "gone";
  if (status === undefined || status === 0 || status === 408 || status === 425 || status === 429 || status >= 500) return "retry";
  return "permanent";
}

export type LedgerStatus = "sent" | "retry" | "failed" | "pruned";

export interface LedgerOutcome {
  status: LedgerStatus;
  /** Seconds until the next attempt when status = "retry". */
  retryInSeconds: number | null;
}

/** Turns a failed attempt into the ledger state. `attemptsMade` includes the attempt that just failed. */
export function outcomeForFailure(cls: FailureClass, attemptsMade: number, remainingTtl: number): LedgerOutcome {
  if (cls === "gone") return { status: "pruned", retryInSeconds: null };
  if (cls === "permanent") return { status: "failed", retryInSeconds: null };
  const delay = retryDelaySeconds(attemptsMade);
  if (delay === null || remainingTtl <= delay) return { status: "failed", retryInSeconds: null };
  return { status: "retry", retryInSeconds: delay };
}
