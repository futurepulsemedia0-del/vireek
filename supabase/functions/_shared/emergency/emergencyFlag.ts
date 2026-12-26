// supabase/functions/_shared/emergency/emergencyFlag.ts
//
// Pure decisions for the flag_emergency_call tool (vapi-webhook toolFlagEmergencyCall), extracted so they are testable:
//  - the calls patch is MERGE-ONLY: null/empty values never overwrite what an earlier event stored, and status is never
//    written (calls.status defaults to 'new_lead' on first insert, so a booked call stays booked);
//  - the escalation target is the person on call right now, then the configured emergency rule (same order as the
//    transfer-destination path);
//  - the reason is trimmed and capped (the voice-security policy caps tool args, this is defence in depth).

export const MAX_REASON_CHARS = 500;

export interface EmergencyFlagInput {
  args: Record<string, unknown>;
  callerNumber: string | null;
  callerName: string | null;
  onCallTarget: string | null;
  ruleTarget: string | null;
  nowIso: string;
}

export interface EmergencyFlagPlan {
  reason: string | null;
  escalationTarget: string | null;
  patch: Record<string, unknown>;
}

function firstText(...vals: unknown[]): string | null {
  for (const v of vals) {
    if (typeof v !== "string") continue;
    const t = v.trim().slice(0, MAX_REASON_CHARS);
    if (t) return t;
  }
  return null;
}

export function buildEmergencyFlag(i: EmergencyFlagInput): EmergencyFlagPlan {
  const reason = firstText(i.args?.reason, i.args?.description);
  const escalationTarget = i.onCallTarget ?? i.ruleTarget ?? null;
  const patch: Record<string, unknown> = { is_emergency: true };
  if (i.callerNumber) patch.caller_phone = i.callerNumber;
  if (i.callerName) patch.caller_name = i.callerName;
  if (reason) patch.summary = reason;
  if (escalationTarget) {
    patch.escalated_to = escalationTarget;
    patch.escalated_at = i.nowIso;
  }
  return { reason, escalationTarget, patch };
}
