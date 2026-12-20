// Pure per-call routing decision for voice-front-door (no Deno, no network, no clock): unit-testable.
// Every inbound call ends in exactly one of: reject (nothing to route to), engine (L0/L1), or degraded (L2-L4).
// The reason is persisted on voice_fallback_calls.decision_reason so "why did this call go there" is answerable later.

import type { Level } from "./ladder.ts";

export const DECISION_REASONS = [
  "engine", "engine_no_answer", "engine_sip_unset", "engine_chaos", "ladder_level", "org_forced_level",
] as const;
export type DecisionReason = (typeof DECISION_REASONS)[number];

export type RejectReason = "number_unknown" | "number_released" | "number_lookup_failed";

/** Only `released` is treated as unroutable: other phone_numbers.status values (pending, porting_*) can still carry live calls. */
export function rejectReasonFor(number: { status: string } | null, lookupFailed: boolean): RejectReason | null {
  if (lookupFailed) return "number_lookup_failed";
  if (!number) return "number_unknown";
  if (number.status === "released") return "number_released";
  return null;
}

export interface RouteInput {
  level: Level;
  levelSource: "org_forced" | "platform" | "default";
  sipConfigured: boolean;
  chaosEngineDown: boolean;
}

export type RouteDecision =
  | { route: "engine"; level: Level; reason: "engine" }
  | { route: "degraded"; level: Level; reason: Exclude<DecisionReason, "engine" | "engine_no_answer"> };

export function decideRoute(i: RouteInput): RouteDecision {
  if (i.level >= 2) {
    return { route: "degraded", level: i.level, reason: i.levelSource === "org_forced" ? "org_forced_level" : "ladder_level" };
  }
  if (i.chaosEngineDown) return { route: "degraded", level: 2, reason: "engine_chaos" };
  if (!i.sipConfigured) return { route: "degraded", level: 2, reason: "engine_sip_unset" };
  return { route: "engine", level: i.level, reason: "engine" };
}
