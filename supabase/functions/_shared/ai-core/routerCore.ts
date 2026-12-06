// supabase/functions/_shared/ai-core/routerCore.ts
//
// Vireek AI Core — router algorithm (non-streaming). Pure: adapters, clock, breaker, policy and
// logger are injected, so it runs under Vitest / node --test without Deno or provider modules.
// router.ts wires the real registry into it.
//
// Per route entry, in priority order:
//   1. skip when the provider is not in `allowedProviders`          (existing behaviour)
//   2. skip when the adapter is missing / not configured            (existing behaviour)
//   3. skip when the REGION constraint is not satisfied             (new, fail closed)
//   4. skip when the circuit breaker is open                        (new, opt-in)
//   5. attempt (+ same-provider retries on transient errors), each attempt bounded by a hard timeout (opt-in)
// If nothing succeeds: AiCoreError("ALL_PROVIDERS_FAILED"). No secret or raw provider body is ever logged.

import type { NormalizedChatRequest, NormalizedChatResponse, RouteEntry, TaskType } from "./types.ts";
import { AiCoreError } from "./types.ts";
import { countsAsProviderFailure, type CircuitBreaker } from "./circuitBreaker.ts";
import { providerSatisfiesRegions, type RouterPolicy } from "./routerPolicy.ts";

export interface RouteAttemptLog {
  provider: string;
  model: string;
  ok: boolean;
  errorCode?: string;
  latencyMs: number;
  firstTokenMs?: number;
}

export interface RouteSkipLog {
  provider: string;
  reason: "region" | "breaker_open";
}

export interface RouteChatResult {
  response: NormalizedChatResponse;
  attempts: RouteAttemptLog[];
  /** Only present when the router skipped a provider because of region or breaker. */
  skipped?: RouteSkipLog[];
}

export interface CoreAdapter {
  chat(req: NormalizedChatRequest): Promise<NormalizedChatResponse>;
  isConfigured(): boolean;
}

export type RouterEvent =
  | { evt: "llm_router.attempt"; task: string; provider: string; model: string; ok: boolean; errorCode?: string; latencyMs: number; attempt: number; fallback: boolean }
  | { evt: "llm_router.skip"; task: string; provider: string; reason: RouteSkipLog["reason"] }
  | { evt: "llm_router.result"; task: string; ok: boolean; provider?: string; model?: string; latencyMs: number; attempts: number; fallback: boolean; skipped: number };

export interface CoreDeps {
  adapters: Readonly<Record<string, CoreAdapter | undefined>>;
  policy: RouterPolicy;
  breaker: CircuitBreaker | null;
  now: () => number;
  log: (e: RouterEvent) => void;
}

export interface CoreOptions {
  allowedProviders?: readonly string[];
  /** Per-call region constraint (e.g. from the tenant's residency). Combined with the policy's constraint: BOTH must hold. */
  allowedRegions?: readonly string[] | null;
  /** Per-call override of policy.maxRetriesPerProvider (0..3). Used by call sites that must keep their original single-attempt behaviour. */
  maxRetriesPerProvider?: number;
}

// Errors worth a same-provider retry (unchanged from the original router).
const RETRYABLE_CODES: ReadonlySet<string> = new Set(["TIMEOUT", "RATE_LIMIT", "PROVIDER_ERROR"]);
const TIMEOUT_GRACE_MS = 250;

function codeOf(err: unknown): string {
  return err instanceof AiCoreError ? err.code : "PROVIDER_ERROR";
}

/** Bounds one attempt. The adapter is also asked to abort itself (req.timeoutMs); the race guarantees we return. */
async function boundedChat(adapter: CoreAdapter, req: NormalizedChatRequest, capMs: number | null): Promise<NormalizedChatResponse> {
  if (capMs === null) return adapter.chat(req);
  const bounded: NormalizedChatRequest = { ...req, timeoutMs: Math.min(req.timeoutMs ?? capMs, capMs) };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AiCoreError("TIMEOUT", `Provider attempt exceeded ${capMs}ms.`)),
      capMs + TIMEOUT_GRACE_MS,
    );
  });
  try {
    return await Promise.race([adapter.chat(bounded), timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function routeChatCore(
  task: TaskType,
  req: NormalizedChatRequest,
  route: readonly RouteEntry[],
  opts: CoreOptions,
  deps: CoreDeps,
): Promise<RouteChatResult> {
  const { policy, breaker, now } = deps;
  const emit = (e: RouterEvent) => {
    if (policy.logLevel === "off") return;
    if (policy.logLevel === "events" && "ok" in e && e.ok) return; // successes only at "all"
    try {
      deps.log(e);
    } catch {
      /* logging must never break an AI call */
    }
  };

  const callStart = now();
  const attempts: RouteAttemptLog[] = [];
  const skipped: RouteSkipLog[] = [];
  let isFirstAttempt = true;

  for (const entry of route) {
    if (opts.allowedProviders && !opts.allowedProviders.includes(entry.provider)) continue;
    const adapter = deps.adapters[entry.provider];
    if (!adapter || !adapter.isConfigured()) continue;

    if (!providerSatisfiesRegions(entry.provider, policy.providerRegions, [policy.allowedRegions, opts.allowedRegions])) {
      skipped.push({ provider: entry.provider, reason: "region" });
      emit({ evt: "llm_router.skip", task, provider: entry.provider, reason: "region" });
      continue;
    }

    const breakerKey = entry.provider;
    if (breaker && !breaker.canAttempt(breakerKey)) {
      skipped.push({ provider: entry.provider, reason: "breaker_open" });
      emit({ evt: "llm_router.skip", task, provider: entry.provider, reason: "breaker_open" });
      continue;
    }

    const maxAttempts = 1 + Math.min(3, Math.max(0, Math.trunc(opts.maxRetriesPerProvider ?? policy.maxRetriesPerProvider)));
    const providerStart = now();
    let lastCode = "PROVIDER_ERROR";
    let response: NormalizedChatResponse | null = null;

    for (let n = 1; n <= maxAttempts; n++) {
      const t0 = now();
      try {
        const r = await boundedChat(adapter, req, policy.attemptTimeoutMs);
        response = { ...r, model: r.model || entry.model };
        breaker?.recordSuccess(breakerKey);
        emit({ evt: "llm_router.attempt", task, provider: entry.provider, model: response.model, ok: true, latencyMs: now() - t0, attempt: n, fallback: !isFirstAttempt });
        break;
      } catch (err) {
        lastCode = codeOf(err);
        if (breaker) {
          if (countsAsProviderFailure(lastCode)) breaker.recordFailure(breakerKey);
          else breaker.recordSuccess(breakerKey); // provider answered; the content was the problem
        }
        emit({ evt: "llm_router.attempt", task, provider: entry.provider, model: entry.model, ok: false, errorCode: lastCode, latencyMs: now() - t0, attempt: n, fallback: !isFirstAttempt });
        if (!RETRYABLE_CODES.has(lastCode)) break;
        if (breaker && n < maxAttempts && breaker.state(breakerKey) === "open") break; // do not hammer an open circuit
      }
    }

    const latencyMs = now() - providerStart;
    if (response) {
      attempts.push({ provider: entry.provider, model: entry.model, ok: true, latencyMs });
      emit({ evt: "llm_router.result", task, ok: true, provider: entry.provider, model: response.model, latencyMs: now() - callStart, attempts: attempts.length, fallback: !isFirstAttempt, skipped: skipped.length });
      return {
        response: { ...response, wasFallback: !isFirstAttempt },
        attempts,
        ...(skipped.length ? { skipped } : {}),
      };
    }

    attempts.push({ provider: entry.provider, model: entry.model, ok: false, errorCode: lastCode, latencyMs });
    isFirstAttempt = false;
  }

  emit({ evt: "llm_router.result", task, ok: false, latencyMs: now() - callStart, attempts: attempts.length, fallback: !isFirstAttempt, skipped: skipped.length });
  // Provider names, error codes, latency only: no secrets, no raw provider output.
  const regionNote = skipped.some((s) => s.reason === "region") ? " Region constraint excluded one or more providers." : "";
  throw new AiCoreError(
    "ALL_PROVIDERS_FAILED",
    `All configured providers failed for task "${task}".${regionNote} Attempts: ${JSON.stringify(attempts)}`,
  );
}
