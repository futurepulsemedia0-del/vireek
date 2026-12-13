/**
 * AI call dispositions — deterministic, high-confidence auto-tagging.
 *
 * Runs once when a call ends (vapi-webhook, end-of-call-report). It ONLY tags
 * outcomes the call data already proves; anything ambiguous is left for staff
 * (the dashboard shows a one-tap suggestion). No LLM call, no extra latency
 * risk, and it can never throw into the webhook.
 *
 *   spam      <- calls.status = 'spam'
 *   booked    <- calls.booking_outcome = 'booked' OR calls.status = 'booked'
 *   no_answer <- voicemail, or <=10s with no transcript   (+ creates a call-back task)
 *
 * Rows are written with source = 'ai' and ai_outcome = the pick, so Analytics
 * can report how often staff agree. Existing dispositions are never touched
 * (ON CONFLICT DO NOTHING): a human decision always wins.
 */
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";

export type AutoOutcome = "spam" | "booked" | "no_answer";

export interface CallFacts {
  status: string | null;
  booking_outcome: string | null;
  is_voicemail: boolean | null;
  duration_seconds: number | null;
  transcript: string | null;
}

export function classifyCallOutcome(c: CallFacts): { outcome: AutoOutcome; confidence: number } | null {
  if (c.status === "spam") return { outcome: "spam", confidence: 0.95 };
  if (c.booking_outcome === "booked" || c.status === "booked") return { outcome: "booked", confidence: 0.9 };
  if (c.is_voicemail || (!(c.transcript ?? "").trim() && (c.duration_seconds ?? 0) <= 10)) {
    return { outcome: "no_answer", confidence: 0.75 };
  }
  return null;
}

/**
 * Kill switch (flag `call_disposition_auto_tag`, seeded ON). A flag that cannot be evaluated keeps the
 * current behaviour (tagging stays on); only an explicit OFF, or a missing flag row, stops it.
 */
export async function isAutoTagEnabled(admin: SupabaseClient, tenantId: string): Promise<boolean> {
  try {
    const { data, error } = await admin.rpc("flag_evaluate", { p_key: "call_disposition_auto_tag", p_tenant: tenantId });
    if (error || typeof data !== "boolean") return true;
    return data;
  } catch {
    return true;
  }
}

export interface AutoTagResult {
  tagged: boolean;
  outcome?: AutoOutcome;
  taskCreated?: boolean;
  reason?: string;
}

export async function autoTagCallDisposition(
  admin: SupabaseClient,
  args: { callId: string; userId: string },
): Promise<AutoTagResult> {
  try {
    const { data: call, error } = await admin
      .from("calls")
      .select("status, booking_outcome, is_voicemail, duration_seconds, transcript, caller_name, caller_phone, customer_id")
      .eq("id", args.callId)
      .eq("user_id", args.userId)
      .maybeSingle();
    if (error || !call) return { tagged: false, reason: "call_not_found" };

    const verdict = classifyCallOutcome(call as CallFacts);
    if (!verdict) return { tagged: false, reason: "not_confident" };

    const who = (call.caller_name as string | null)?.trim() || (call.caller_phone as string | null)?.trim() || "caller";
    const task = verdict.outcome === "no_answer"
      ? {
        title: `Call back ${who}`.slice(0, 200),
        description: "Created automatically: the call ended without a conversation.",
        due_at: new Date(Date.now() + 2 * 3_600_000).toISOString(),
      }
      : null;

    // One transaction in the database: task first, then the disposition that links it.
    const { data: result, error: rpcError } = await admin.rpc("auto_tag_call_disposition", {
      p_call_id: args.callId,
      p_user_id: args.userId,
      p_outcome: verdict.outcome,
      p_confidence: verdict.confidence,
      p_task: task,
    });
    if (rpcError) return { tagged: false, reason: "rpc_failed" };
    const res = result as { tagged?: boolean; reason?: string; task_created?: boolean } | null;
    if (!res?.tagged) return { tagged: false, reason: typeof res?.reason === "string" ? res.reason : "not_tagged" };
    return { tagged: true, outcome: verdict.outcome, taskCreated: Boolean(res.task_created) };
  } catch {
    return { tagged: false, reason: "error" };
  }
}
