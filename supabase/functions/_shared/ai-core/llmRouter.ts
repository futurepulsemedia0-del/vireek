// supabase/functions/_shared/ai-core/llmRouter.ts
//
// Vireek AI Core — structured-JSON call facade for edge functions that used to call a provider directly.
// Wires llmJsonCore.ts to the real router/registry. Edge-function runtime only (Deno).
//
// Usage:
//   if (isLlmAvailable("job_compliance_review")) {
//     const out = await callLlmJson({ task: "job_compliance_review", system, prompt, maxTokens: 1100, temperature: 0.2,
//                                      timeoutMs: 25_000, responseSchema: SCHEMA, accountId: ownerId, source: "analyze-job-compliance" });
//     if (out.ok) { /* out.text is the raw JSON text; validate it exactly as before */ }
//   }

import type { TaskType } from "./types.ts";
import { routeChat } from "./router.ts";
import { ALL_ADAPTERS, getRouteForTask } from "./registry.ts";
import {
  callLlmJsonCore,
  isLlmJsonAvailable,
  type LlmJsonDeps,
  type LlmJsonOutcome,
  type LlmJsonRequest,
} from "./llmJsonCore.ts";

export type { LlmJsonOutcome, LlmJsonRequest };

function isAvailable(task: TaskType, allowedProviders?: readonly string[]): boolean {
  return getRouteForTask(task).some(
    (e) => (!allowedProviders || allowedProviders.includes(e.provider)) && ALL_ADAPTERS[e.provider]?.isConfigured() === true,
  );
}

// Cost + latency go to ai_usage_logs / the cost ledger through the existing logUsage(). costTracking.ts is
// imported lazily so that a problem in the cost module can only ever drop the log line, never the AI answer.
function recordUsage(input: Parameters<NonNullable<LlmJsonDeps["recordUsage"]>>[0]): void {
  void (async () => {
    try {
      const cost = await import("./costTracking.ts");
      await cost.logUsage({
        accountId: input.request.accountId,
        task: input.request.task,
        source: input.request.source,
        response: input.result.response,
        usage: cost.resolveUsage(input.req, input.result.response),
        attempts: input.result.attempts,
      });
    } catch {
      console.error("[llm-router] usage log skipped");
    }
  })();
}

const deps: LlmJsonDeps = {
  route: routeChat as LlmJsonDeps["route"],
  isAvailable,
  env: (n) => Deno.env.get(n),
  recordUsage,
};

/** True when at least one provider this call site is allowed to use is configured. */
export function isLlmAvailable(task: TaskType): boolean {
  return isLlmJsonAvailable(deps, task);
}

export function callLlmJson(r: LlmJsonRequest): Promise<LlmJsonOutcome> {
  return callLlmJsonCore(deps, r);
}
