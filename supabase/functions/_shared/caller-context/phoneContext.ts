// supabase/functions/_shared/caller-context/phoneContext.ts
//
// Customer-type and customer-memory prompt blocks for the pre-call briefing, fed by ONE service-role RPC
// (public.voice_caller_phone_context, migration 20290404000000_voice_caller_phone_context.sql) that matches the number with
// phone_key() instead of an exact string. Pure TypeScript apart from the type-only RpcClient import and the shared
// neutralizer, so it runs under vitest and in the edge runtime.

import type { RpcClient } from "../identity-resolution.ts";
import { neutralizeUntrusted } from "../voice-security/outputFilter.ts";
import type { Scanner } from "./core.ts";

export interface CallerPhoneContext {
  customerType: "commercial" | "residential" | null;
  slaResponseHours: number | null;
  memories: { fact: string; category: "preference" | "recurring_issue" }[];
}

export const EMPTY_PHONE_CONTEXT: CallerPhoneContext = { customerType: null, slaResponseHours: null, memories: [] };

const MAX_MEMORIES = 12;
const MAX_FACT_CHARS = 300;

/** Defensive parse: the RPC result is data from the database, not trusted structure. Anything unexpected is dropped. */
export function parsePhoneContext(raw: unknown): CallerPhoneContext {
  if (!raw || typeof raw !== "object") return EMPTY_PHONE_CONTEXT;
  const r = raw as Record<string, unknown>;
  const customerType = r.customer_type === "commercial" || r.customer_type === "residential" ? r.customer_type : null;
  const sla = typeof r.sla_response_hours === "number" ? r.sla_response_hours : Number(r.sla_response_hours);
  const slaResponseHours = Number.isFinite(sla) && sla > 0 && sla <= 24 * 365 ? sla : null;
  const memories: CallerPhoneContext["memories"] = [];
  if (Array.isArray(r.memories)) {
    for (const m of r.memories) {
      if (!m || typeof m !== "object") continue;
      const { fact, category } = m as Record<string, unknown>;
      if (typeof fact !== "string" || !fact.trim()) continue;
      if (category !== "preference" && category !== "recurring_issue") continue;
      memories.push({ fact, category });
      if (memories.length >= MAX_MEMORIES) break;
    }
  }
  return { customerType, slaResponseHours, memories };
}

/**
 * Memoised loader: both prompt blocks await the same single RPC. Throws on an RPC error so the caller's budget wrapper
 * records the failure (and the log shows it) instead of silently treating a missing function as "no data".
 */
export function createPhoneContextLoader(rpc: RpcClient, ownerId: string, phone: string | null): () => Promise<CallerPhoneContext> {
  let pending: Promise<CallerPhoneContext> | undefined;
  return () => {
    pending ??= (async () => {
      if (!phone) return EMPTY_PHONE_CONTEXT;
      const { data, error } = await rpc.rpc("voice_caller_phone_context", { p_owner: ownerId, p_phone: phone });
      if (error) throw new Error(`voice_caller_phone_context: ${error.message}`);
      return parsePhoneContext(data);
    })();
    return pending;
  };
}

/** Same wording as before the refactor, minus the contract reference (an identifier the voice agent does not need). */
export function buildCustomerTypeText(ctx: CallerPhoneContext, commercialSlaPolicy: string | null | undefined): string {
  const parts: string[] = [];
  if (ctx.customerType === "commercial") {
    parts.push("This caller is a COMMERCIAL account.");
    if (ctx.slaResponseHours) {
      parts.push(
        `They have a contracted ${ctx.slaResponseHours}-hour response SLA — treat scheduling for this call as priority and don't offer a slower timeline than that without flagging it.`,
      );
    }
  } else if (ctx.customerType === "residential") {
    parts.push("This caller is a residential customer — standard scheduling and pricing applies.");
  }
  if (commercialSlaPolicy) parts.push(`Business policy for commercial/SLA accounts: ${commercialSlaPolicy}`);
  return parts.join(" ");
}

/** Only preference / recurring_issue facts, each neutralized as untrusted stored text. */
export function buildCustomerMemoryText(ctx: CallerPhoneContext, scan: Scanner): string {
  const scanner = (t: string) => {
    const r = scan(t);
    return { score: r.score, rules: r.rules ?? [] };
  };
  const lines = ctx.memories
    .map((m) => neutralizeUntrusted(m.fact, { source: "customer_memory", maxChars: MAX_FACT_CHARS, scan: scanner }).text)
    .filter((t): t is string => !!t)
    .map((t) => `- ${t}`)
    .join("\n");
  if (!lines) return "";
  return `Known facts about this returning customer from prior calls (use naturally, don't recite as a list):\n${lines}`;
}
