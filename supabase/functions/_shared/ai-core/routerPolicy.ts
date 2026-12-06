// supabase/functions/_shared/ai-core/routerPolicy.ts
//
// Vireek AI Core — router policy. Pure (env reader is injected). EVERY feature defaults to
// OFF so a deployment that sets none of these variables behaves exactly like before.
//
//   AI_ROUTER_ATTEMPT_TIMEOUT_MS   hard cap per provider attempt (ms, 500..120000). Unset = adapter's own timeout only.
//   AI_ROUTER_MAX_RETRIES          same-provider retries on TIMEOUT/RATE_LIMIT/PROVIDER_ERROR (0..3). Unset = 1 (legacy).
//   AI_ROUTER_BREAKER              "1" enables the per-provider circuit breaker.
//   AI_ROUTER_BREAKER_THRESHOLD / _WINDOW_MS / _COOLDOWN_MS   optional breaker tuning.
//   AI_ROUTER_ALLOWED_REGIONS      comma list, e.g. "eu". Set = region constraint ACTIVE (fail closed).
//   AI_ROUTER_PROVIDER_REGIONS_JSON  {"<provider>": ["<region>", ...]}: where each provider PROCESSES data.
//                                    TODO(owner)/TODO(counsel): fill from each vendor's contract/DPA. Never guessed in code.
//   AI_ROUTER_LOG                  "off" | "events" (default: failures + skips) | "all"

import { DEFAULT_BREAKER_CONFIG, type BreakerConfig } from "./circuitBreaker.ts";

export type RouterLogLevel = "off" | "events" | "all";

export interface RouterPolicy {
  attemptTimeoutMs: number | null;
  maxRetriesPerProvider: number;
  breaker: BreakerConfig | null;
  allowedRegions: readonly string[] | null;
  providerRegions: Readonly<Record<string, readonly string[]>>;
  logLevel: RouterLogLevel;
}

export const LEGACY_POLICY: RouterPolicy = {
  attemptTimeoutMs: null,
  maxRetriesPerProvider: 1,
  breaker: null,
  allowedRegions: null,
  providerRegions: {},
  logLevel: "events",
};

type EnvReader = (name: string) => string | undefined;

function intIn(raw: string | undefined, min: number, max: number): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

export function normalizeRegion(r: string): string {
  return r.trim().toLowerCase();
}

export function parseRegionList(raw: string | undefined): string[] | null {
  if (raw === undefined) return null;
  const list = raw.split(",").map(normalizeRegion).filter(Boolean);
  return list.length ? [...new Set(list)] : null;
}

export function parseProviderRegions(raw: string | undefined): Record<string, string[]> {
  if (!raw) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  const out: Record<string, string[]> = {};
  for (const [provider, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (!Array.isArray(value)) continue;
    const regions = value.filter((v): v is string => typeof v === "string").map(normalizeRegion).filter(Boolean);
    if (regions.length) out[provider] = [...new Set(regions)];
  }
  return out;
}

export function readRouterPolicy(env: EnvReader): RouterPolicy {
  const timeout = intIn(env("AI_ROUTER_ATTEMPT_TIMEOUT_MS"), 500, 120_000);
  const retries = intIn(env("AI_ROUTER_MAX_RETRIES"), 0, 3);
  const breakerOn = env("AI_ROUTER_BREAKER") === "1";
  const level = env("AI_ROUTER_LOG");
  return {
    attemptTimeoutMs: timeout,
    maxRetriesPerProvider: retries ?? LEGACY_POLICY.maxRetriesPerProvider,
    breaker: breakerOn
      ? {
          failureThreshold: intIn(env("AI_ROUTER_BREAKER_THRESHOLD"), 1, 100) ?? DEFAULT_BREAKER_CONFIG.failureThreshold,
          windowMs: intIn(env("AI_ROUTER_BREAKER_WINDOW_MS"), 1_000, 3_600_000) ?? DEFAULT_BREAKER_CONFIG.windowMs,
          cooldownMs: intIn(env("AI_ROUTER_BREAKER_COOLDOWN_MS"), 1_000, 3_600_000) ?? DEFAULT_BREAKER_CONFIG.cooldownMs,
        }
      : null,
    allowedRegions: parseRegionList(env("AI_ROUTER_ALLOWED_REGIONS")),
    providerRegions: parseProviderRegions(env("AI_ROUTER_PROVIDER_REGIONS_JSON")),
    logLevel: level === "off" || level === "all" || level === "events" ? level : LEGACY_POLICY.logLevel,
  };
}

/**
 * Region rule (strict residency, fail closed):
 *  - no constraint            -> every provider allowed;
 *  - constraint, provider has NO declared regions -> NOT allowed (unknown is not compliant);
 *  - constraint, provider declares regions -> allowed only if EVERY declared region is inside the constraint
 *    (a provider that "may process in eu or us" cannot satisfy an eu-only constraint).
 * When both an env constraint and a per-call constraint exist, a provider must satisfy BOTH.
 */
export function providerSatisfiesRegions(
  provider: string,
  providerRegions: Readonly<Record<string, readonly string[]>>,
  constraints: ReadonlyArray<readonly string[] | null | undefined>,
): boolean {
  const declared = providerRegions[provider];
  for (const c of constraints) {
    if (!c) continue;
    if (!declared || declared.length === 0) return false;
    const allowed = new Set(c.map(normalizeRegion));
    if (!declared.every((r) => allowed.has(normalizeRegion(r)))) return false;
  }
  return true;
}
