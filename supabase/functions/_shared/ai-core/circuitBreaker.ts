// supabase/functions/_shared/ai-core/circuitBreaker.ts
//
// Vireek AI Core — per-key circuit breaker. Pure: no Deno, no I/O, injectable clock.
// State lives in the memory of one edge isolate (best effort by design): a cold isolate
// starts "closed", which is the safe default. It never blocks the LAST resort path on
// its own — the router decides what to do when every provider is open.
//
// closed    -> normal. `failureThreshold` counted failures inside `windowMs` open it.
// open      -> attempts are refused until `cooldownMs` has passed.
// half_open -> exactly ONE probe attempt is allowed; success closes, failure re-opens.

import type { AiCoreErrorCode } from "./types.ts";

export type BreakerState = "closed" | "open" | "half_open";

export interface BreakerConfig {
  failureThreshold: number;
  windowMs: number;
  cooldownMs: number;
}

export const DEFAULT_BREAKER_CONFIG: BreakerConfig = {
  failureThreshold: 5,
  windowMs: 60_000,
  cooldownMs: 30_000,
};

/** Error codes that say "this provider is unhealthy". Content problems (INVALID_RESPONSE) and
 *  policy outcomes (guardrails, budget) are NOT provider health signals. */
const HEALTH_FAILURE_CODES: ReadonlySet<string> = new Set<AiCoreErrorCode>([
  "TIMEOUT",
  "RATE_LIMIT",
  "PROVIDER_ERROR",
  "AUTH",
]);

export function countsAsProviderFailure(code: string | undefined): boolean {
  return code !== undefined && HEALTH_FAILURE_CODES.has(code);
}

interface Entry {
  failures: number[]; // timestamps (ms) of counted failures inside the window
  openedAt: number | null;
  probing: boolean;
}

export interface CircuitBreaker {
  /** True when an attempt may start now. In half_open this RESERVES the single probe slot. */
  canAttempt(key: string): boolean;
  recordSuccess(key: string): void;
  recordFailure(key: string): void;
  state(key: string): BreakerState;
  reset(key?: string): void;
}

export function createCircuitBreaker(
  config: BreakerConfig = DEFAULT_BREAKER_CONFIG,
  now: () => number = Date.now,
): CircuitBreaker {
  const entries = new Map<string, Entry>();

  const get = (key: string): Entry => {
    let e = entries.get(key);
    if (!e) {
      e = { failures: [], openedAt: null, probing: false };
      entries.set(key, e);
    }
    return e;
  };

  const stateOf = (e: Entry): BreakerState => {
    if (e.openedAt === null) return "closed";
    return now() - e.openedAt >= config.cooldownMs ? "half_open" : "open";
  };

  return {
    canAttempt(key) {
      const e = get(key);
      const s = stateOf(e);
      if (s === "closed") return true;
      if (s === "open") return false;
      if (e.probing) return false; // one probe at a time
      e.probing = true;
      return true;
    },
    recordSuccess(key) {
      const e = get(key);
      e.failures = [];
      e.openedAt = null;
      e.probing = false;
    },
    recordFailure(key) {
      const e = get(key);
      const t = now();
      const wasHalfOpen = stateOf(e) === "half_open";
      e.probing = false;
      if (wasHalfOpen) {
        e.openedAt = t; // failed probe: fresh cool-down
        return;
      }
      e.failures = e.failures.filter((x) => t - x < config.windowMs);
      e.failures.push(t);
      if (e.failures.length >= config.failureThreshold) e.openedAt = t;
    },
    state(key) {
      return stateOf(get(key));
    },
    reset(key) {
      if (key === undefined) entries.clear();
      else entries.delete(key);
    },
  };
}
