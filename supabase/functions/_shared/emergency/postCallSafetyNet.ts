// supabase/functions/_shared/emergency/postCallSafetyNet.ts
//
// Post-call safety net for calls.is_emergency. The live path (vapi-webhook: flag_emergency_call + the deterministic
// override in applyEmergencyOverride) only runs when the model makes a tool call. If it never does, nothing else sets
// the flag for a normal assistant. This runs the same pure rules (vertical-ai/emergencyRules.ts) over the CALLER's
// turns only (role "user"). Agent turns are excluded on purpose: "if you smell gas, leave the house" is not a report.
// Pure, no I/O, never throws.

import { classifyUrgency } from "../vertical-ai/emergencyRules.ts";
import type { SafetyFlag } from "../vertical-ai/types.ts";

const MAX_TURNS = 400;
const MAX_TURN_CHARS = 1000; // same cap as observability/callTimeline.ts
const MAX_RULES = 50;

export interface PostCallEmergencyVerdict {
  emergency: boolean;
  flags: SafetyFlag[];
  rules: string[];
  turnsScanned: number;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Caller utterances from message.artifact.messages[] (role "user"). Returns [] when the shape is absent. */
export function callerTurns(message: unknown): string[] {
  if (!isObj(message) || !isObj(message.artifact)) return [];
  const raw = message.artifact.messages;
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const r of raw) {
    if (out.length >= MAX_TURNS) break;
    if (!isObj(r) || r.role !== "user") continue;
    const text = typeof r.message === "string" ? r.message : typeof r.content === "string" ? r.content : "";
    const t = text.trim();
    if (t) out.push(t.slice(0, MAX_TURN_CHARS));
  }
  return out;
}

/** Each caller turn is classified on its own: joining turns would let "near(...)" rules match across turn boundaries. */
export function detectPostCallEmergency(message: unknown): PostCallEmergencyVerdict {
  const turns = callerTurns(message);
  const flags = new Set<SafetyFlag>();
  const rules = new Set<string>();
  let emergency = false;
  for (const text of turns) {
    try {
      const v = classifyUrgency({ text });
      if (!v.override) continue;
      emergency = true;
      for (const f of v.flags) flags.add(f);
      for (const r of v.rules) rules.add(r);
    } catch { /* a rule failure must never break end-of-call processing */ }
  }
  return { emergency, flags: [...flags], rules: [...rules].slice(0, MAX_RULES), turnsScanned: turns.length };
}
