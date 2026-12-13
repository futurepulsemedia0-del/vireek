// supabase/functions/_shared/on-call-transfer/outcome.ts
//
// Closes the loop on a transfer attempt using Vapi's end-of-call `endedReason`.
// Vapi documents that `assistant-forwarded-call` does NOT prove the destination answered, so it maps to
// "unconfirmed", never "connected". Only reasons Vapi documents as transfer failures map to failed / no_answer / busy.

import type { DbLike } from "./runtime.ts";

export type OutcomeStatus = "unconfirmed" | "no_answer" | "busy" | "failed";

export interface Outcome {
  status: OutcomeStatus;
  detail: string;
}

const TERMINAL = new Set(["connected", "no_answer", "busy", "failed"]);

/** Only a safe slug ever reaches the database. */
function slug(reason: string): string {
  return reason.toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 80);
}

export function mapEndedReason(reason: unknown): Outcome | null {
  if (typeof reason !== "string" || !reason.trim()) return null;
  const r = slug(reason.trim());
  if (!r) return null;
  if (r.includes("forwarding.no-answer")) return { status: "no_answer", detail: r };
  if (r.includes("forwarding.operator-busy")) return { status: "busy", detail: r };
  if (r.includes("error-transfer-failed") || r.includes("error-warm-transfer")) return { status: "failed", detail: r };
  return { status: "unconfirmed", detail: r };
}

/**
 * Records the outcome on the latest attempt of this call, once. Terminal statuses are never rewritten.
 * Tenant-scoped, never throws. Returns true only when a row was updated.
 */
export async function recordTransferOutcome(
  db: DbLike,
  userId: string,
  vapiCallId: string,
  endedReason: unknown,
): Promise<boolean> {
  const outcome = mapEndedReason(endedReason);
  if (!outcome) return false;
  try {
    const { data: row, error } = await db
      .from("warm_transfer_attempts")
      .select("id, status")
      .eq("user_id", userId)
      .eq("vapi_call_id", vapiCallId)
      .order("attempt_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !row?.id || TERMINAL.has(row.status)) return false;
    if (row.status === "unconfirmed" && outcome.status === "unconfirmed") return false;

    const { error: upErr } = await db
      .from("warm_transfer_attempts")
      .update({ status: outcome.status, detail: outcome.detail })
      .eq("id", row.id)
      .eq("user_id", userId)
      .in("status", ["planned", "unconfirmed"]);
    return !upErr;
  } catch {
    return false;
  }
}
