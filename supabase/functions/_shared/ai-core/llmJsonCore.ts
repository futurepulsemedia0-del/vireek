// supabase/functions/_shared/ai-core/llmJsonCore.ts
//
// Vireek AI Core — "one structured-JSON LLM call through the router". Pure: the router, availability
// check, env and usage logger are injected (see llmRouter.ts for the real wiring).
//
// DEFAULT = identical to the legacy direct-Gemini call sites it replaces:
//   - provider chain restricted to Gemini, ONE attempt, same prompt/temperature/token cap/timeout/schema.
// LLM_ROUTER_FALLBACK=1 lifts the restriction: the task's ordered chain (with the router's retry, timeout,
// circuit-breaker and region rules) is used. Region rules apply in both modes.

import type { NormalizedChatRequest, ProviderId, TaskType } from "./types.ts";
import { AiCoreError } from "./types.ts";
import type { RouteChatResult } from "./routerCore.ts";

export const LEGACY_PROVIDERS: readonly ProviderId[] = ["gemini"];

export interface LlmJsonRequest {
  task: TaskType;
  system: string;
  prompt: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  /** Gemini structured-output schema. Other providers ignore it and rely on JSON mode. */
  responseSchema?: Record<string, unknown>;
  accountId?: string;
  /** Edge function name for the cost log. */
  source?: string;
  /** Tenant residency constraint, when the caller knows it. Combined with AI_ROUTER_ALLOWED_REGIONS. */
  regions?: readonly string[] | null;
}

export type LlmJsonOutcome =
  | { ok: true; text: string; provider: string; model: string; latencyMs: number; wasFallback: boolean }
  | { ok: false; reason: "not_configured" | "failed"; code?: string };

export interface LlmJsonDeps {
  route(
    task: TaskType,
    req: NormalizedChatRequest,
    allowedProviders?: readonly string[],
    routeOverride?: undefined,
    extra?: { allowedRegions?: readonly string[] | null; maxRetriesPerProvider?: number },
  ): Promise<RouteChatResult>;
  isAvailable(task: TaskType, allowedProviders?: readonly string[]): boolean;
  env(name: string): string | undefined;
  recordUsage?(input: { request: LlmJsonRequest; req: NormalizedChatRequest; result: RouteChatResult }): void;
}

export function fallbackEnabled(env: (n: string) => string | undefined): boolean {
  return env("LLM_ROUTER_FALLBACK") === "1";
}

/** Providers a migrated call site may use right now (undefined = the task's whole chain). */
export function resolveAllowedProviders(env: (n: string) => string | undefined): readonly string[] | undefined {
  return fallbackEnabled(env) ? undefined : LEGACY_PROVIDERS;
}

export function buildJsonChatRequest(r: LlmJsonRequest): NormalizedChatRequest {
  return {
    system: r.system,
    messages: [{ role: "user", content: r.prompt }],
    maxTokens: r.maxTokens,
    temperature: r.temperature,
    jsonMode: true,
    timeoutMs: r.timeoutMs,
    ...(r.responseSchema ? { responseSchema: r.responseSchema } : {}),
  };
}

export function isLlmJsonAvailable(deps: LlmJsonDeps, task: TaskType): boolean {
  return deps.isAvailable(task, resolveAllowedProviders(deps.env));
}

export async function callLlmJsonCore(deps: LlmJsonDeps, r: LlmJsonRequest): Promise<LlmJsonOutcome> {
  const fallback = fallbackEnabled(deps.env);
  const allowed = resolveAllowedProviders(deps.env);
  if (!deps.isAvailable(r.task, allowed)) return { ok: false, reason: "not_configured" };

  const req = buildJsonChatRequest(r);
  try {
    const result = await deps.route(r.task, req, allowed, undefined, {
      allowedRegions: r.regions,
      ...(fallback ? {} : { maxRetriesPerProvider: 0 }),
    });
    try {
      deps.recordUsage?.({ request: r, req, result });
    } catch {
      /* usage logging must never break the call */
    }
    const { response } = result;
    return {
      ok: true,
      text: response.text,
      provider: response.provider,
      model: response.model,
      latencyMs: response.latencyMs,
      wasFallback: response.wasFallback,
    };
  } catch (err) {
    return { ok: false, reason: "failed", code: err instanceof AiCoreError ? err.code : "PROVIDER_ERROR" };
  }
}
