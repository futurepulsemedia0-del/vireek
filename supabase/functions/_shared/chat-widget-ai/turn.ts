// supabase/functions/_shared/chat-widget-ai/turn.ts
//
// Orchestrates ONE visitor turn with every side effect injected (`TurnDeps`), so the full
// behaviour (limits, modes, fallbacks, persistence) is unit-testable without Deno, Supabase or a
// model. The edge function (chat-widget-answer/index.ts) wires the real dependencies.

import { LIMITS, isAnswerMode, type AnswerMode, type TurnSource, type TurnStatus } from "./modes.ts";
import type { ChatRule } from "./rules.ts";
import { handoffReply } from "./safety.ts";
import { findReplyViolations } from "../autoReply/decision.ts";
import {
  finalizeReply,
  historyFromStoredTurns,
  planStage1,
  planStage2,
  type KbPassage,
  type RetrievalTier,
  type StoredTurn,
} from "./pipeline.ts";
import { redactPii } from "../ai-core/siteAssistantLogic.ts";

export const KEY_RE = /^cw_[0-9a-f]{32}$/;
export const SESSION_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface AccountConfig {
  ownerId: string;
  allowedDomains: string[];
  businessName: string;
  mode: AnswerMode;
  brief: string;
  rules: ChatRule[];
  dailyCap: number;
}

export interface TurnRequest {
  key: unknown;
  host: unknown;
  session: unknown;
  message: unknown;
  ipHash: string;
}

export interface TurnRow {
  account_owner_id: string;
  session_id: string;
  ip_hash: string;
  mode: AnswerMode;
  question_redacted: string;
  answer: string | null;
  source: TurnSource;
  status: TurnStatus;
  grounded: boolean;
  needs_attention: boolean;
  provider: string | null;
  model: string | null;
  latency_ms: number | null;
}

export interface TurnDeps {
  /** Returns null when the key is unknown / the widget is disabled. */
  loadAccount(key: string): Promise<AccountConfig | null>;
  counts(ownerId: string, session: string, ipHash: string): Promise<{ session: number; ip: number }>;
  /** Atomically reserves one model call against the per-account and platform daily caps. */
  reserve(ownerId: string, dailyCap: number): Promise<"ok" | "owner_cap" | "global_cap">;
  /** Gives the reserved slot back when the provider call failed (no cost was incurred). */
  refund(ownerId: string): Promise<void>;
  recentTurns(ownerId: string, session: string): Promise<StoredTurn[]>;
  retrieve(ownerId: string, message: string): Promise<{ tier: RetrievalTier; passages: KbPassage[] }>;
  generate(args: {
    ownerId: string;
    system: string;
    history: { role: "user" | "assistant"; content: string }[];
    message: string;
  }): Promise<{ text: string; provider: string; model: string; latencyMs: number }>;
  saveTurn(row: TurnRow): Promise<string | null>;
  recordGap(ownerId: string, message: string, tier: RetrievalTier): Promise<void>;
}

export interface TurnResult {
  status: number;
  body: Record<string, unknown>;
}

/** Mirror of public.chat_widget_host_allowed(): empty list = any host; otherwise exact or subdomain match. */
export function hostAllowed(allowed: readonly string[], host: string): boolean {
  if (allowed.length === 0) return true;
  const h = host.toLowerCase();
  return allowed.some((d) => h === d || h.endsWith("." + d));
}

const json = (status: number, body: Record<string, unknown>): TurnResult => ({ status, body });

export async function handleTurn(deps: TurnDeps, req: TurnRequest): Promise<TurnResult> {
  const key = typeof req.key === "string" ? req.key : "";
  const session = typeof req.session === "string" ? req.session.toLowerCase() : "";
  const message = typeof req.message === "string" ? req.message.trim() : "";
  const host = typeof req.host === "string" ? req.host.trim().toLowerCase().slice(0, 253) : "";

  if (!KEY_RE.test(key) || !SESSION_RE.test(session)) return json(400, { error: "bad_request" });
  if (!message) return json(400, { error: "message_required" });
  if (message.length > LIMITS.message) return json(400, { error: "message_too_long", max: LIMITS.message });

  const cfg = await deps.loadAccount(key);
  // Same answer for "unknown key" and "wrong host": do not let callers probe which keys exist.
  if (!cfg || !isAnswerMode(cfg.mode) || !hostAllowed(cfg.allowedDomains, host)) return json(403, { error: "unavailable" });

  if (cfg.mode === "human_support") return json(200, { status: "handoff", reply: handoffReply(message) });

  const counts = await deps.counts(cfg.ownerId, session, req.ipHash);
  if (counts.session >= LIMITS.sessionPerHour || counts.ip >= LIMITS.ipPerHour) {
    return json(429, { error: "rate_limited" });
  }

  const base = {
    account_owner_id: cfg.ownerId,
    session_id: session,
    ip_hash: req.ipHash,
    mode: cfg.mode,
    question_redacted: redactPii(message, LIMITS.message) || "[empty]",
  };

  const finish = async (
    row: { answer: string | null; source: TurnSource; status: TurnStatus; grounded?: boolean; needs_attention?: boolean; provider?: string; model?: string; latency_ms?: number },
    body: Record<string, unknown>,
  ): Promise<TurnResult> => {
    const turnId = await deps
      .saveTurn({
        ...base,
        answer: row.answer,
        source: row.source,
        status: row.status,
        grounded: row.grounded ?? false,
        needs_attention: row.needs_attention ?? false,
        provider: row.provider ?? null,
        model: row.model ?? null,
        latency_ms: row.latency_ms ?? null,
      })
      .catch(() => null);
    return json(200, { ...body, turnId });
  };

  const handoff = (source: Extract<TurnSource, "handoff">) =>
    finish({ answer: handoffReply(message), source, status: "handoff" }, { status: "handoff", reply: handoffReply(message) });

  const s1 = planStage1({ mode: cfg.mode, message, rules: cfg.rules });
  if (s1.kind === "emergency") {
    return finish({ answer: s1.reply, source: "emergency", status: "sent" }, { status: "answered", reply: s1.reply, offerHuman: true });
  }
  if (s1.kind === "rule") {
    return finish({ answer: s1.reply, source: "rule", status: "sent", grounded: true }, { status: "answered", reply: s1.reply, offerHuman: false });
  }
  if (s1.kind === "handoff") return handoff("handoff");

  let tier: RetrievalTier = "unavailable";
  let passages: KbPassage[] = [];
  if (s1.needsRetrieval) {
    try {
      const r = await deps.retrieve(cfg.ownerId, message);
      tier = r.tier;
      passages = r.passages;
    } catch {
      tier = "unavailable";
      passages = [];
    }
    if (tier !== "confident") void deps.recordGap(cfg.ownerId, message, tier).catch(() => undefined);
  }

  const s2 = planStage2({ mode: cfg.mode, message, businessName: cfg.businessName, brief: cfg.brief, tier, passages });
  if (s2.kind === "handoff") return handoff("handoff");

  // Atomic daily ceilings (per account + platform). Fail closed: if the reservation itself errors, a person answers.
  const slot = await deps.reserve(cfg.ownerId, cfg.dailyCap).catch(() => "owner_cap" as const);
  if (slot !== "ok") return handoff("handoff");

  const history = historyFromStoredTurns(await deps.recentTurns(cfg.ownerId, session).catch(() => []));
  let generated: Awaited<ReturnType<TurnDeps["generate"]>>;
  try {
    generated = await deps.generate({ ownerId: cfg.ownerId, system: s2.system, history, message });
  } catch {
    await deps.refund(cfg.ownerId).catch(() => undefined);
    return handoff("handoff");
  }
  const reply = finalizeReply(generated.text);
  if (!reply) return handoff("handoff");

  const meta = {
    grounded: s2.grounded,
    needs_attention: s2.needsAttention,
    provider: generated.provider,
    model: generated.model,
    latency_ms: Math.max(0, Math.round(generated.latencyMs)),
  };

  if (cfg.mode === "hitl") {
    // The draft is stored for a human and is NOT returned to the visitor.
    return finish({ answer: reply, source: s2.source, status: "pending_review", ...meta }, { status: "pending" });
  }
  // A price that is not in the business brief or knowledge passages never reaches the visitor.
  if (findReplyViolations(reply, { groundingText: s2.system, allowedUrls: [] }).includes("ungrounded_amount")) {
    return handoff("handoff");
  }
  return finish({ answer: reply, source: s2.source, status: "sent", ...meta }, { status: "answered", reply, offerHuman: s2.needsAttention });
}
