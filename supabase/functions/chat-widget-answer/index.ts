// supabase/functions/chat-widget-answer/index.ts
//
// Public (verify_jwt = false), key-gated endpoint behind the tenant website chat widget's AI modes.
// All decision logic lives in _shared/chat-widget-ai (pure + unit-tested); this file only wires the
// real dependencies: Supabase (service role), the tenant knowledge base, and the Vireek AI Core.
//
// Request  POST { key, host, session, message }   (session = client-generated uuid)
// Response 200 { status: "answered", reply, offerHuman, turnId }
//          200 { status: "pending", turnId }                 (human-reviewed mode: poll get_chat_widget_reply)
//          200 { status: "handoff", reply, turnId }          (show the existing leave-a-message form)
//          400 bad input | 403 unavailable | 429 rate limited
//
// Optional secrets: CHAT_WIDGET_IP_SALT (salts the stored IP hash; falls back to a project-derived salt) and
// CHAT_WIDGET_AI_GLOBAL_DAILY_CAP (platform-wide model calls per UTC day; unset or 0 = no platform cap).

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { askVireekAi } from "../_shared/ai-core/index.ts";
import { classifyEpistemicBoundary, recordEpistemicBoundary } from "../_shared/ai-core/epistemicBoundary.ts";
import { searchKnowledge } from "../_shared/knowledge/search.ts";
import { isAnswerMode } from "../_shared/chat-widget-ai/modes.ts";
import { sanitizeRules } from "../_shared/chat-widget-ai/rules.ts";
import { handleTurn, type AccountConfig, type TurnDeps } from "../_shared/chat-widget-ai/turn.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const MAX_BODY_BYTES = 4096;

function respond(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

async function hashIp(ip: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Browsers set Origin and page script cannot forge it; fall back to the body host for non-browser callers. */
function requestHost(req: Request, bodyHost: unknown): string {
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).hostname.toLowerCase();
    } catch { /* fall through */ }
  }
  return typeof bodyHost === "string" ? bodyHost : "";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return respond(405, { error: "method_not_allowed" });

  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return respond(400, { error: "bad_request" });
    let body: Record<string, unknown> | null = null;
    try {
      body = JSON.parse(raw);
    } catch { /* handled below */ }
    if (!body || typeof body !== "object") return respond(400, { error: "bad_request" });

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) return respond(500, { error: "server_error" });
    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

    const ip =
      req.headers.get("cf-connecting-ip")?.trim() ||
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "unknown";
    const ipHash = await hashIp(ip, Deno.env.get("CHAT_WIDGET_IP_SALT") || supabaseUrl);

    const deps: TurnDeps = {
      async loadAccount(key) {
        const { data: s } = await admin
          .from("chat_widget_settings")
          .select("account_owner_id, allowed_domains")
          .eq("public_key", key)
          .eq("enabled", true)
          .maybeSingle();
        if (!s) return null;
        const ownerId = s.account_owner_id as string;
        const [{ data: ai }, { data: profile }] = await Promise.all([
          admin.from("chat_widget_ai_settings").select("answer_mode, brief, rules, daily_cap").eq("account_owner_id", ownerId).maybeSingle(),
          admin.from("profiles").select("company_name").eq("id", ownerId).maybeSingle(),
        ]);
        const cfg: AccountConfig = {
          ownerId,
          allowedDomains: Array.isArray(s.allowed_domains) ? (s.allowed_domains as string[]) : [],
          businessName: typeof profile?.company_name === "string" ? profile.company_name : "",
          mode: ai && isAnswerMode(ai.answer_mode) ? ai.answer_mode : "human_support",
          brief: typeof ai?.brief === "string" ? ai.brief : "",
          rules: sanitizeRules(ai?.rules).rules,
          dailyCap: typeof ai?.daily_cap === "number" ? ai.daily_cap : 200,
        };
        return cfg;
      },

      async counts(ownerId, session, ipHashValue) {
        const hourAgo = new Date(Date.now() - 3_600_000).toISOString();
        const base = () => admin.from("chat_widget_ai_turns").select("id", { count: "exact", head: true }).eq("account_owner_id", ownerId);
        const [s, i] = await Promise.all([
          base().eq("session_id", session).gte("created_at", hourAgo),
          base().eq("ip_hash", ipHashValue).gte("created_at", hourAgo),
        ]);
        // If counting fails we FAIL CLOSED (report the limit as reached) rather than allow unbounded spend.
        if (s.error || i.error) return { session: 1e9, ip: 1e9 };
        return { session: s.count ?? 0, ip: i.count ?? 0 };
      },

      async reserve(ownerId, dailyCap) {
        const raw = Number(Deno.env.get("CHAT_WIDGET_AI_GLOBAL_DAILY_CAP") ?? "0");
        const globalCap = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0; // 0 = no platform-wide cap
        const { data, error } = await admin.rpc("chat_widget_ai_reserve", { p_owner: ownerId, p_owner_cap: dailyCap, p_global_cap: globalCap });
        if (error || (data !== "ok" && data !== "owner_cap" && data !== "global_cap")) return "owner_cap"; // fail closed
        return data;
      },

      async refund(ownerId) {
        await admin.rpc("chat_widget_ai_refund", { p_owner: ownerId });
      },


      async recentTurns(ownerId, session) {
        const { data } = await admin
          .from("chat_widget_ai_turns")
          .select("question_redacted, answer, status")
          .eq("account_owner_id", ownerId)
          .eq("session_id", session)
          .order("created_at", { ascending: false })
          .limit(4);
        return ((data ?? []) as { question_redacted: string; answer: string | null; status: string }[]).reverse();
      },

      async retrieve(ownerId, message) {
        const result = await searchKnowledge(admin, ownerId, message, { audience: "customer", limit: 3 });
        if (result.hits.length === 0) return { tier: "no_coverage", passages: [] };
        const { tier } = classifyEpistemicBoundary(result, result.semantic);
        return {
          tier,
          passages: result.hits.map((h) => ({ title: h.title, text: (h.summary || h.body || "").trim() })).filter((p) => p.text),
        };
      },

      async generate({ ownerId, system, history, message }) {
        const res = await askVireekAi({
          task: "general",
          messages: [...history, { role: "user", content: message }],
          maxTokens: 300,
          temperature: 0.2,
          extraInstructions: system,
          skipKnowledgeBrief: true, // never mix Vireek's own marketing knowledge into a tenant's chat
          accountId: ownerId,
          source: "chat-widget-answer",
        });
        return { text: res.text, provider: res.meta.provider, model: res.meta.model, latencyMs: res.meta.latencyMs };
      },

      async saveTurn(row) {
        const { data, error } = await admin.from("chat_widget_ai_turns").insert(row).select("id").single();
        if (error) {
          console.error(JSON.stringify({ event: "chat_widget_turn_save_failed", code: error.code }));
          return null;
        }
        return (data as { id: string }).id;
      },

      async recordGap(ownerId, message, tier) {
        await recordEpistemicBoundary(admin, ownerId, message, { tier: tier === "weak_match" ? "weak_match" : "no_coverage", bestScore: 0 }, "chat");
      },
    };

    const result = await handleTurn(deps, {
      key: body.key,
      host: requestHost(req, body.host),
      session: body.session,
      message: body.message,
      ipHash,
    });
    return respond(result.status, result.body);
  } catch (err) {
    console.error(JSON.stringify({ event: "chat_widget_answer_error", error: err instanceof Error ? err.message : String(err) }));
    return respond(500, { error: "server_error" });
  }
});
