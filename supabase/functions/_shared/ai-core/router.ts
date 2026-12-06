// supabase/functions/_shared/ai-core/router.ts
//
// Vireek AI Core — Router. Walks a task's provider chain in priority
// order, skips unconfigured providers, retries once on transient errors,
// falls through to the next provider on ANY failure. Finite — never loops
// forever, and the outer loop always advances regardless of error type.
// The non-streaming algorithm lives in routerCore.ts (pure, unit-tested); opt-in
// timeout / circuit breaker / region rules are configured in routerPolicy.ts.

import type {
  ChatStreamHandler,
  NormalizedChatRequest,
  RouteEntry,
  TaskType,
} from "./types.ts";
import { AiCoreError } from "./types.ts";
import { ALL_ADAPTERS, getRouteForTask } from "./registry.ts";
import { createTtftTracker } from "./ttft.ts";
import { createCircuitBreaker, countsAsProviderFailure, type CircuitBreaker } from "./circuitBreaker.ts";
import { providerSatisfiesRegions, readRouterPolicy, type RouterPolicy } from "./routerPolicy.ts";
import { routeChatCore, type RouteAttemptLog, type RouteChatResult, type RouterEvent } from "./routerCore.ts";

export type { RouteAttemptLog, RouteChatResult };

export interface RouteExtra {
  /** Per-call region constraint (e.g. the tenant's residency). Combined with AI_ROUTER_ALLOWED_REGIONS: BOTH must hold. */
  allowedRegions?: readonly string[] | null;
  /** Per-call override of AI_ROUTER_MAX_RETRIES (0..3). */
  maxRetriesPerProvider?: number;
}

// Policy + breaker are read per call from env (all features default OFF -> legacy behaviour).
// The breaker's state lives in this isolate's memory and is rebuilt only when its tuning changes.
let breakerRef: { sig: string; breaker: CircuitBreaker } | null = null;

function getRouterRuntime(): { policy: RouterPolicy; breaker: CircuitBreaker | null } {
  const policy = readRouterPolicy((n) => Deno.env.get(n));
  if (!policy.breaker) return { policy, breaker: null };
  const sig = JSON.stringify(policy.breaker);
  if (!breakerRef || breakerRef.sig !== sig) breakerRef = { sig, breaker: createCircuitBreaker(policy.breaker) };
  return { policy, breaker: breakerRef.breaker };
}

function logRouterEvent(e: RouterEvent): void {
  const line = JSON.stringify(e);
  if (e.evt === "llm_router.skip" || ("ok" in e && !e.ok)) console.warn(line);
  else console.log(line);
}

export async function routeChat(
  task: TaskType,
  req: NormalizedChatRequest,
  allowedProviders?: readonly string[],
  routeOverride?: readonly RouteEntry[], // versioned route; omitted = code defaults
  extra?: RouteExtra, // per-call region constraint / retry override (omitted = policy defaults)
): Promise<RouteChatResult> {
  const route = routeOverride ?? getRouteForTask(task);
  const { policy, breaker } = getRouterRuntime();
  return routeChatCore(
    task,
    req,
    route,
    { allowedProviders, allowedRegions: extra?.allowedRegions, maxRetriesPerProvider: extra?.maxRetriesPerProvider },
    { adapters: ALL_ADAPTERS, policy, breaker, now: Date.now, log: logRouterEvent },
  );
}

/**
 * Streaming counterpart to `routeChat`. Walks the same provider chain in
 * the same order, but delivers text to `onDelta` as it arrives instead of
 * waiting for a complete reply.
 *
 * Fallback rule: a provider is only abandoned mid-attempt if it fails
 * BEFORE sending its first chunk (bad key, timeout connecting, non-2xx,
 * etc.) — at that point nothing has reached the caller yet, so moving to
 * the next provider is invisible to the end user. Once a provider has
 * started streaming real content, we're committed to it: there is no way
 * to "unsend" text a person is already reading, so if it dies mid-stream
 * we simply end the stream with whatever was produced (the calling edge
 * function still gets a well-formed result, just possibly shorter than
 * a full answer) instead of throwing away visible progress.
 *
 * A provider with no `chatStream` implementation still participates: its
 * plain `chat()` reply is delivered as a single chunk, so every entry in
 * the chain "streams" from the router's point of view even if not every
 * adapter streams on the wire.
 */
export async function routeChatStream(
  task: TaskType,
  req: NormalizedChatRequest,
  onDelta: ChatStreamHandler,
  allowedProviders?: readonly string[],
  allowedRegions?: readonly string[] | null,
): Promise<RouteChatResult> {
  const route = getRouteForTask(task);
  const { policy, breaker } = getRouterRuntime();
  const attempts: RouteAttemptLog[] = [];
  let isFirstAttempt = true;

  for (const entry of route) {
    if (allowedProviders && !allowedProviders.includes(entry.provider)) continue;
    const adapter = ALL_ADAPTERS[entry.provider];
    if (!adapter || !adapter.isConfigured()) continue;
    if (!providerSatisfiesRegions(entry.provider, policy.providerRegions, [policy.allowedRegions, allowedRegions])) continue;
    if (breaker && !breaker.canAttempt(entry.provider)) continue;

    const start = Date.now();
    const ttft = createTtftTracker(start);
    let sentAnything = false;
    const guardedOnDelta: ChatStreamHandler = (delta) => {
      if (delta) sentAnything = true;
      ttft.markDelta(delta);
      onDelta(delta);
    };

    try {
      const response = adapter.chatStream
        ? await adapter.chatStream(req, guardedOnDelta)
        : await adapter.chat(req).then((r) => {
            if (r.text) guardedOnDelta(r.text);
            return r;
          });

      const latencyMs = Date.now() - start;
      breaker?.recordSuccess(entry.provider);
      attempts.push({ provider: entry.provider, model: entry.model, ok: true, latencyMs, ...(ttft.firstTokenMs !== undefined ? { firstTokenMs: ttft.firstTokenMs } : {}) });
      return {
        response: { ...response, model: response.model || entry.model, wasFallback: !isFirstAttempt },
        attempts,
      };
    } catch (err) {
      const latencyMs = Date.now() - start;
      const code = err instanceof AiCoreError ? err.code : "PROVIDER_ERROR";
      if (breaker) {
        if (countsAsProviderFailure(code)) breaker.recordFailure(entry.provider);
        else breaker.recordSuccess(entry.provider);
      }
      attempts.push({ provider: entry.provider, model: entry.model, ok: false, errorCode: code, latencyMs, ...(ttft.firstTokenMs !== undefined ? { firstTokenMs: ttft.firstTokenMs } : {}) });

      if (sentAnything) {
        // Content already reached the caller — end the stream here rather
        // than trying (and failing) to hand off to a different provider.
        return {
          response: {
            text: "",
            provider: entry.provider,
            model: entry.model,
            latencyMs,
            wasFallback: !isFirstAttempt,
          },
          attempts,
        };
      }

      isFirstAttempt = false;
      // Nothing was sent yet for this provider — safe to fall through.
    }
  }

  throw new AiCoreError(
    "ALL_PROVIDERS_FAILED",
    `All configured providers failed for task "${task}". Attempts: ${JSON.stringify(attempts)}`,
  );
}
