// supabase/functions/_shared/emergency/flagEmergencyCall.ts
//
// Orchestration of the flag_emergency_call tool with every side effect injected, so the whole flow is testable:
//   decide (emergencyFlag.ts) -> persist (merge-only upsert) -> hand off to escalation -> tell the assistant what to do.
// Invariants: a persistence failure NEVER downgrades the emergency (the assistant is still told to transfer now), the
// hand-off never throws into the tool reply, and no hand-off is attempted for a call that was not persisted.

import { buildEmergencyFlag } from "./emergencyFlag.ts";
import type { EscalationPayload } from "./escalationDispatch.ts";

export const REPLY_PERSIST_FAILED =
  "This has been treated as an emergency. Please connect the caller to the on-call number immediately regardless of system status.";
export const REPLY_WITH_CONTACT = "Emergency flagged and the on-call contact will be notified. Please transfer the caller now.";
export const REPLY_NO_CONTACT =
  "Emergency flagged. This business has no dedicated emergency contact configured, so please transfer to the main forwarding number now.";

export interface FlagEmergencyDeps {
  now(): Date;
  /** Person on call right now (on-call schedule). */
  onCallTarget(now: Date): string | null;
  /** Configured emergency escalation rule. */
  ruleTarget(): string | null;
  /** Merge-only upsert of the calls row; null when it could not be written. */
  upsertCall(patch: Record<string, unknown>): Promise<{ id: string } | null>;
  /** Hand the call to escalation. Implementations decide whether to await or defer; errors are swallowed here. */
  handOff(payload: EscalationPayload): Promise<void>;
}

export interface FlagEmergencyInput {
  args: Record<string, unknown>;
  callerNumber: string | null;
  callerName: string | null;
  userId: string;
}

export async function flagEmergencyCall(deps: FlagEmergencyDeps, input: FlagEmergencyInput): Promise<string> {
  const now = deps.now();
  const plan = buildEmergencyFlag({
    args: input.args,
    callerNumber: input.callerNumber,
    callerName: input.callerName,
    onCallTarget: deps.onCallTarget(now),
    ruleTarget: deps.ruleTarget(),
    nowIso: now.toISOString(),
  });

  let row: { id: string } | null = null;
  try {
    row = await deps.upsertCall(plan.patch);
  } catch {
    row = null;
  }
  if (!row) return REPLY_PERSIST_FAILED;

  try {
    await deps.handOff({
      call_id: row.id,
      user_id: input.userId,
      ...(input.callerNumber ? { caller_phone: input.callerNumber } : {}),
      ...(input.callerName ? { caller_name: input.callerName } : {}),
      ...(plan.reason ? { summary: plan.reason, issue_description: plan.reason } : {}),
      ...(plan.escalationTarget ? { contact_phone: plan.escalationTarget } : {}),
    });
  } catch { /* the reply to the assistant must not depend on the hand-off */ }

  return plan.escalationTarget ? REPLY_WITH_CONTACT : REPLY_NO_CONTACT;
}
