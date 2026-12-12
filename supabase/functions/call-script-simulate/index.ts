// supabase/functions/call-script-simulate/index.ts
//
// Test-call simulator for the Call Scripts dashboard page. Runs AS the
// authenticated user (anon key + their JWT): the owner types as the CALLER,
// this returns what the AI receptionist would say next if the given script
// draft were live. Nothing is persisted and no real call, SMS, or booking is
// ever triggered. The service-role key is used for ONE thing only: the
// edge_rate_limit_hit() RPC (service_role-only grant); it never reads data.
//
// Guards: authenticated + `can_edit_call_scripts()` (same DB gate as the
// tables), per-account rate limit (fails closed), strict payload validation
// (_shared/call-scripts/simulator.ts), compliance-lock pre-check identical to
// the DB trigger, tenant AI budget + cost ledger via askVireekAi(accountId),
// small token budget, untrusted reply normalised and reviewed.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { AiCoreError, askVireekAi, safeFallbackMessage } from "../_shared/ai-core/index.ts";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { logError, logInfo } from "../_shared/log.ts";
import {
  SIM_LIMITS,
  buildSimulatorInstructions,
  modelHistory,
  normalizeReply,
  parseSimulateRequest,
  reviewReply,
} from "../_shared/call-scripts/simulator.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json" };

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...jsonHeaders, ...extra } });
}

/** AI-core failures → stable status + code the UI can translate. Message stays the safe fallback text. */
function aiFailure(err: unknown): { status: number; code: string } {
  if (err instanceof AiCoreError) {
    if (err.code === "BUDGET_EXCEEDED") return { status: 429, code: "budget_exceeded" };
    if (err.code === "TIMEOUT") return { status: 504, code: "ai_timeout" };
    if (err.code === "GUARDRAIL_BLOCKED") return { status: 422, code: "guardrail_blocked" };
  }
  return { status: 502, code: "ai_unavailable" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const startedAt = Date.now();
  let ownerId: string | null = null;
  try {
    const authClient = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      auth: { persistSession: false },
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });

    const {
      data: { user },
    } = await authClient.auth.getUser();
    if (!user) return json({ error: "Not authenticated.", code: "unauthenticated" }, 401);

    const [perm, owner] = await Promise.all([authClient.rpc("can_edit_call_scripts"), authClient.rpc("get_account_owner_id")]);
    if (perm.error) throw perm.error;
    if (perm.data !== true) return json({ error: "You don't have permission to test call scripts.", code: "forbidden" }, 403);
    if (owner.error || typeof owner.data !== "string" || !owner.data) throw owner.error ?? new Error("account owner lookup failed");
    ownerId = owner.data;

    // Per-account limits (every teammate shares the owner's bucket). Fails closed: no limiter, no model call.
    const limiter = dbRateLimiter(
      createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
        auth: { persistSession: false },
      }),
    );
    let limit: { allowed: boolean; retryAfter: number };
    try {
      limit = await limiter.hit(`call-script-simulate:m:${ownerId}`, SIM_LIMITS.perMinute, 60);
      if (limit.allowed) limit = await limiter.hit(`call-script-simulate:d:${ownerId}`, SIM_LIMITS.perDay, 86_400);
    } catch {
      logError({ event: "call_script_simulate_limiter_unavailable", owner_id: ownerId });
      return json({ error: "The simulator is busy right now. Please try again in a minute.", code: "limiter_unavailable" }, 503);
    }
    if (!limit.allowed) {
      return json(
        { error: "Too many test messages for now. Please wait and try again.", code: "rate_limited", retry_after: limit.retryAfter },
        429,
        { "Retry-After": String(limit.retryAfter) },
      );
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).length > SIM_LIMITS.maxBodyBytes) {
      return json({ error: "Request is too large.", code: "payload_too_large" }, 413);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Invalid JSON body.", code: "invalid_json" }, 400);
    }
    const parsed = parseSimulateRequest(payload);
    if (!parsed.ok) {
      return json(
        { error: parsed.message, code: parsed.code, ...(parsed.violations ? { violations: parsed.violations.map((v) => v.ruleId) } : {}) },
        parsed.code === "locked_language" ? 422 : 400,
      );
    }
    const sim = parsed.value;

    // Business facts — best effort, under the caller's own RLS.
    let assistantName = "Sarah";
    const facts: string[] = [];
    try {
      const { data: bp } = await authClient.from("business_profile").select("*").maybeSingle();
      if (bp) {
        if (typeof bp.assistant_name === "string" && bp.assistant_name.trim()) assistantName = bp.assistant_name.trim().slice(0, 40);
        if (typeof bp.primary_industry === "string" && bp.primary_industry) facts.push(`Trade: ${bp.primary_industry}`);
        if (Array.isArray(bp.services_offered) && bp.services_offered.length) {
          facts.push(`Services: ${bp.services_offered.slice(0, 15).map(String).join(", ")}`);
        }
        if (typeof bp.service_area === "string" && bp.service_area) facts.push(`Service area: ${bp.service_area.slice(0, 200)}`);
      }
    } catch {
      // simulation still works without business facts
    }

    const history = modelHistory(sim.turns);
    const result = await askVireekAi({
      task: "general",
      maxTokens: 220,
      temperature: 0.5,
      timeoutMs: 20000,
      // The receptionist must not be grounded in Vireek's own product knowledge.
      skipKnowledgeBrief: true,
      accountId: ownerId,
      source: "call-script-simulate",
      extraInstructions: buildSimulatorInstructions({
        assistantName,
        facts,
        scenario: sim.scenario,
        opening_line: sim.opening_line,
        body: sim.body,
      }),
      messages: history.map((t) => ({
        role: t.role === "caller" ? ("user" as const) : ("assistant" as const),
        content: t.content,
      })),
    });

    const reply = normalizeReply(result.text);
    if (!reply) return json({ error: "The simulator returned an empty reply. Try again.", code: "empty_reply" }, 502);

    const review = reviewReply({
      reply,
      callerMessage: history[history.length - 1].content,
      allowedText: [sim.opening_line, sim.body, ...facts].join("\n"),
    });
    logInfo({
      event: "call_script_simulate_turn",
      owner_id: ownerId,
      scenario: sim.scenario,
      turns: sim.turns.length,
      latency_ms: result.meta.latencyMs,
      total_ms: Date.now() - startedAt,
      provider: result.meta.provider,
      model: result.meta.model,
      fallback: result.meta.wasFallback,
      flags: review,
    });

    return json({
      reply,
      latency_ms: result.meta.latencyMs,
      provider: result.meta.provider,
      model: result.meta.model,
      review,
    });
  } catch (err) {
    const failure = aiFailure(err);
    logError({
      event: "call_script_simulate_failed",
      owner_id: ownerId,
      code: failure.code,
      reason: err instanceof AiCoreError ? err.code : err instanceof Error ? err.name : "unknown",
    });
    return json({ error: safeFallbackMessage(err), code: failure.code }, failure.status);
  }
});
