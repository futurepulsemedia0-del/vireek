// supabase/functions/_shared/voice-hardening/humanTransfer.ts
//
// Pure helpers for the request_human_transfer tool and the transfer-destination-request webhook.
// No I/O, no Deno APIs: unit-tested with vitest next to this file.
//
//  * sanitizeTransferReason  — model-supplied text (untrusted): control chars stripped, whitespace collapsed,
//                              capped at 300 code points (same cap as toolPolicy.ts and the DB CHECK).
//  * buildHumanTransferPatch — the `calls` upsert patch. Unlike the old inline patch it never writes NULL over an
//                              existing caller_phone / caller_name and never touches `summary`.
//  * pickTransferDestination — first VALID E.164 candidate that is not the caller's own number (a transfer to the
//                              caller would loop the call back into the assistant).
//  * humanTransferToolReply  — what the model is told to say; never promises a transfer that cannot happen.

import { isValidE164 } from "./escalation.ts";

export const HUMAN_TRANSFER_REASON_MAX = 300;

export type TransferDestinationKind = "emergency" | "human_rule" | "forwarding_number";

export interface TransferCandidate {
  kind: TransferDestinationKind;
  number: string | null | undefined;
}

export interface TransferPick {
  number: string;
  kind: TransferDestinationKind;
}

export function sanitizeTransferReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const points = Array.from(cleaned);
  return points.length > HUMAN_TRANSFER_REASON_MAX ? points.slice(0, HUMAN_TRANSFER_REASON_MAX).join("").trimEnd() : cleaned;
}

export function buildHumanTransferPatch(input: {
  reason: unknown;
  callerNumber: string | null;
  callerName: string | null;
}): Record<string, unknown> {
  const patch: Record<string, unknown> = { human_transfer_requested: true };
  if (input.callerNumber) patch.caller_phone = input.callerNumber;
  if (input.callerName) patch.caller_name = input.callerName;
  const reason = sanitizeTransferReason(input.reason);
  if (reason) patch.human_transfer_reason = reason;
  return patch;
}

function digitsOnly(v: string | null | undefined): string {
  return (v ?? "").replace(/\D/g, "");
}

export function isSameNumber(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = digitsOnly(a);
  return da.length > 0 && da === digitsOnly(b);
}

export function pickTransferDestination(
  candidates: readonly TransferCandidate[],
  callerNumber: string | null | undefined,
): { pick: TransferPick | null; skippedSelf: boolean } {
  let skippedSelf = false;
  for (const c of candidates) {
    if (!isValidE164(c.number)) continue;
    if (isSameNumber(c.number, callerNumber)) {
      skippedSelf = true;
      continue;
    }
    return { pick: { number: c.number, kind: c.kind }, skippedSelf };
  }
  return { pick: null, skippedSelf };
}

export function humanTransferToolReply(pick: TransferPick | null): string {
  if (!pick) {
    return "No live transfer number is available for this call. Do not promise a transfer. Apologize briefly, tell the caller the team has been notified and will call back, and confirm the caller's name and best callback number.";
  }
  return pick.kind === "human_rule"
    ? "Got it — connecting the caller to a live team member now."
    : "Got it — this business has no dedicated live-transfer number configured, so please connect the caller to the main forwarding number now.";
}
