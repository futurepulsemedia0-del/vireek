// supabase/functions/_shared/textback/service.ts
//
// Database glue for Missed-Call Text-Back. The decision rules live in policy.ts (pure); this file loads the facts,
// claims the send atomically (text_back_claim) and records the outcome (text_back_finish).
//
// Everything is expressed over a small `TextBackPorts` interface so the flow is testable without a database;
// supabasePorts() is the production adapter.
//
// Gate mode (env TEXT_BACK_GATE_MODE): "enforce" (default) | "shadow" (log what would be skipped, send as before) | "off".

import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { normalizePhone } from "../compliance/dncCheck.ts";
import {
  callbackStillNeeded,
  decideTextBack,
  normalizeSettings,
  type TextBackCall,
  type TextBackFacts,
  type TextBackSettings,
} from "./policy.ts";

export type GateMode = "enforce" | "shadow" | "off";

export function parseTextBackGateMode(v: string | undefined | null): GateMode {
  const s = (v ?? "").trim().toLowerCase();
  return s === "shadow" || s === "off" ? s : "enforce";
}

export interface RunLike {
  id: string;
  workflow_id: string;
  user_id: string;
  entity_type: string | null;
  entity_id: string | null;
  customer_phone: string | null;
}

export interface TextBackPorts {
  /** trigger_event of the run's workflow definition (null when not found). */
  workflowTrigger(workflowId: string, userId: string): Promise<string | null>;
  loadSettings(userId: string): Promise<Record<string, unknown> | null>;
  loadCall(callId: string, userId: string): Promise<(TextBackCall & { id: string; leadId: string | null }) | null>;
  ownNumbers(userId: string): Promise<string[]>;
  /** Status of this run's ledger row (null = none yet). */
  dispatchStatus(runId: string): Promise<string | null>;
  hasLaterContact(userId: string, callId: string, callDatetime: string, phoneVariants: string[]): Promise<boolean>;
  leadStage(leadId: string, userId: string): Promise<string | null>;
  claim(args: { userId: string; runId: string; callId: string; phone: string; cooldownMinutes: number }): Promise<{ claimed: boolean; reason?: string }>;
  finish(runId: string, status: "sent" | "deferred" | "failed" | "suppressed", sid: string | null, reason: string | null): Promise<void>;
  log(event: string, data: Record<string, unknown>): void;
}

export type TextBackBegin =
  | { kind: "not_applicable" }
  | { kind: "skip"; reason: string }
  | { kind: "error"; error: string }
  /** track=false: a later SMS step of a run whose first text already went out; it is not claimed or recorded again. */
  | { kind: "go"; settings: TextBackSettings; track: boolean };

function phoneVariants(raw: string, e164: string): string[] {
  return [...new Set([raw, e164, e164.replace(/^\+/, "")].filter((x) => x.length > 0))];
}

interface Loaded {
  settings: TextBackSettings;
  facts: Omit<TextBackFacts, "now">;
  callId: string;
  e164: string;
}

async function loadFacts(ports: TextBackPorts, run: RunLike): Promise<Loaded | { error: string } | { skip: string }> {
  const callId = run.entity_id as string;
  const settings = normalizeSettings(await ports.loadSettings(run.user_id));
  const call = await ports.loadCall(callId, run.user_id);
  if (!call) return { skip: "call_not_found" };
  const e164 = run.customer_phone ? normalizePhone(run.customer_phone) : null;
  const own = (await ports.ownNumbers(run.user_id)).map((n) => normalizePhone(n));
  const variants = e164 && run.customer_phone ? phoneVariants(run.customer_phone, e164) : [];
  const laterContact = call.callDatetime && variants.length > 0
    ? await ports.hasLaterContact(run.user_id, callId, call.callDatetime, variants)
    : false;
  const stage = call.leadId ? await ports.leadStage(call.leadId, run.user_id) : null;
  return {
    settings,
    callId,
    e164: e164 ?? "",
    facts: {
      settings,
      phone: e164,
      ownNumbers: own,
      call: { status: call.status, isVoicemail: call.isVoicemail, callerKind: call.callerKind, callDatetime: call.callDatetime, bookingOutcome: call.bookingOutcome },
      laterContact,
      leadProgressed: stage !== null && stage !== "new",
    },
  };
}

/** Appears applicable only for sms steps of call.missed runs. Anything else is untouched legacy behaviour. */
async function isMissedCallRun(ports: TextBackPorts, run: RunLike): Promise<boolean> {
  if (run.entity_type !== "call" || !run.entity_id) return false;
  return (await ports.workflowTrigger(run.workflow_id, run.user_id)) === "call.missed";
}

export async function beginTextBack(ports: TextBackPorts, run: RunLike, mode: GateMode, now: Date = new Date()): Promise<TextBackBegin> {
  if (mode === "off") return { kind: "not_applicable" };
  try {
    if (!(await isMissedCallRun(ports, run))) return { kind: "not_applicable" };
    const loaded = await loadFacts(ports, run);
    if ("error" in loaded) return { kind: "error", error: loaded.error };
    if ("skip" in loaded) {
      if (mode === "shadow") { ports.log("text_back_shadow_would_skip", { run_id: run.id, reason: loaded.skip }); return { kind: "not_applicable" }; }
      return { kind: "skip", reason: loaded.skip };
    }
    const prior = await ports.dispatchStatus(run.id);
    if (prior === "sent" || prior === "deferred") {
      // A later SMS step of the same run (custom workflow). The first text already counted against the cooldown; here we only
      // re-check that the caller still needs it. Age and voicemail rules apply to the first text only.
      const again = callbackStillNeeded(loaded.facts);
      if (!again.send) return mode === "shadow" ? { kind: "not_applicable" } : { kind: "skip", reason: again.reason };
      return mode === "shadow" ? { kind: "not_applicable" } : { kind: "go", settings: loaded.settings, track: false };
    }
    const decision = decideTextBack({ ...loaded.facts, now });
    if (!decision.send) {
      if (mode === "shadow") { ports.log("text_back_shadow_would_skip", { run_id: run.id, reason: decision.reason }); return { kind: "not_applicable" }; }
      return { kind: "skip", reason: decision.reason };
    }
    if (mode === "shadow") {
      const dup = await ports.claim({ userId: run.user_id, runId: run.id, callId: loaded.callId, phone: loaded.e164, cooldownMinutes: loaded.settings.cooldownMinutes });
      if (!dup.claimed) ports.log("text_back_shadow_would_skip", { run_id: run.id, reason: dup.reason ?? "claim_denied" });
      // Shadow never changes behaviour: the claim row is released so legacy sending proceeds exactly as before.
      if (dup.claimed) await ports.finish(run.id, "failed", null, "shadow_release");
      return { kind: "not_applicable" };
    }
    const claim = await ports.claim({ userId: run.user_id, runId: run.id, callId: loaded.callId, phone: loaded.e164, cooldownMinutes: loaded.settings.cooldownMinutes });
    if (!claim.claimed) return { kind: "skip", reason: claim.reason ?? "claim_denied" };
    return { kind: "go", settings: loaded.settings, track: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    ports.log("text_back_gate_error", { run_id: run.id, error });
    return { kind: "error", error };
  }
}

/** Gate for the 10-minute callback step of the call.missed playbook. */
export async function checkCallback(ports: TextBackPorts, run: RunLike, mode: GateMode): Promise<{ proceed: true } | { proceed: false; reason: string } | { error: string }> {
  if (mode === "off") return { proceed: true };
  try {
    if (!(await isMissedCallRun(ports, run))) return { proceed: true };
    const loaded = await loadFacts(ports, run);
    if ("error" in loaded) return { error: loaded.error };
    if ("skip" in loaded) return mode === "shadow" ? { proceed: true } : { proceed: false, reason: loaded.skip };
    const d = callbackStillNeeded(loaded.facts);
    if (d.send) return { proceed: true };
    if (mode === "shadow") { ports.log("text_back_shadow_would_skip", { run_id: run.id, reason: `callback_${d.reason}` }); return { proceed: true }; }
    return { proceed: false, reason: d.reason };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    ports.log("text_back_gate_error", { run_id: run.id, error });
    return { error };
  }
}

export async function finishTextBack(ports: TextBackPorts, runId: string, status: "sent" | "deferred" | "failed" | "suppressed", sid: string | null, reason: string | null): Promise<void> {
  try {
    await ports.finish(runId, status, sid, reason);
  } catch (err) {
    ports.log("text_back_finish_error", { run_id: runId, error: err instanceof Error ? err.message : String(err) });
  }
}

// ---------------------------------------------------------------- production adapter

const FALLBACK_CHANNELS = "(voice_fallback,carrier_reconcile)";

export function supabasePorts(admin: SupabaseClient): TextBackPorts {
  return {
    async workflowTrigger(workflowId, userId) {
      const { data, error } = await admin.from("workflow_definitions").select("trigger_event").eq("id", workflowId).eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`workflow_definitions: ${error.message}`);
      return (data?.trigger_event as string | undefined) ?? null;
    },
    async loadSettings(userId) {
      const { data, error } = await admin.from("text_back_settings").select("*").eq("user_id", userId).maybeSingle();
      if (error) throw new Error(`text_back_settings: ${error.message}`);
      return (data as Record<string, unknown> | null) ?? null;
    },
    async loadCall(callId, userId) {
      const { data, error } = await admin
        .from("calls")
        .select("id, status, is_voicemail, caller_kind, call_datetime, lead_id, booking_outcome")
        .eq("id", callId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new Error(`calls: ${error.message}`);
      if (!data) return null;
      return {
        id: data.id as string,
        status: (data.status as string | null) ?? null,
        isVoicemail: data.is_voicemail === true,
        callerKind: (data.caller_kind as string | null) ?? null,
        callDatetime: (data.call_datetime as string | null) ?? null,
        bookingOutcome: (data.booking_outcome as string | null) ?? null,
        leadId: (data.lead_id as string | null) ?? null,
      };
    },
    async ownNumbers(userId) {
      const { data } = await admin.from("phone_numbers").select("phone_number").eq("account_id", userId).limit(200);
      return ((data ?? []) as { phone_number: string | null }[]).map((r) => r.phone_number ?? "").filter((n) => n.length > 0);
    },
    async dispatchStatus(runId) {
      const { data, error } = await admin.from("text_back_dispatches").select("status").eq("run_id", runId).maybeSingle();
      if (error) throw new Error(`text_back_dispatches: ${error.message}`);
      return (data?.status as string | undefined) ?? null;
    },
    async hasLaterContact(userId, callId, callDatetime, variants) {
      // "Reached" = a later call from the same number that was NOT itself unanswered (not missed / voicemail / fallback row).
      const { data, error } = await admin
        .from("calls")
        .select("id")
        .eq("user_id", userId)
        .in("caller_phone", variants)
        .neq("id", callId)
        .gt("call_datetime", callDatetime)
        .eq("is_voicemail", false)
        .neq("status", "missed")
        .neq("status", "spam")
        .or(`source_channel.is.null,source_channel.not.in.${FALLBACK_CHANNELS}`)
        .limit(1);
      if (error) throw new Error(`calls(later): ${error.message}`);
      return (data ?? []).length > 0;
    },
    async leadStage(leadId, userId) {
      const { data } = await admin.from("leads").select("stage").eq("id", leadId).eq("user_id", userId).maybeSingle();
      return (data?.stage as string | undefined) ?? null;
    },
    async claim(a) {
      const { data, error } = await admin.rpc("text_back_claim", {
        p_user_id: a.userId, p_run_id: a.runId, p_call_id: a.callId, p_phone: a.phone, p_cooldown_minutes: a.cooldownMinutes,
      });
      if (error) throw new Error(`text_back_claim: ${error.message}`);
      const r = (data ?? {}) as { claimed?: boolean; reason?: string };
      return { claimed: r.claimed === true, reason: r.reason };
    },
    async finish(runId, status, sid, reason) {
      const { error } = await admin.rpc("text_back_finish", { p_run_id: runId, p_status: status, p_sid: sid, p_reason: reason });
      if (error) throw new Error(`text_back_finish: ${error.message}`);
    },
    log(event, data) {
      console.log(JSON.stringify({ event, ...data }));
    },
  };
}
