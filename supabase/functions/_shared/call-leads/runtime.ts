// I/O around public.capture_call_lead. Never logs names, numbers, addresses or problem text.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { isAutomationEnabled } from "../automation/gate.ts";
import { redactCardData } from "../pci/cardData.ts";
import {
  groundLeadFields, type LeadFields, liveToolReply, normalizeLeadFields, shouldCaptureAfterCall, type PostCallSignals,
} from "./core.ts";

export const CALL_LEAD_AUTOMATION_SLUG = "ai-call-lead-capture";

interface CaptureResult { status: string; reason?: string; lead_id?: string; missing?: string[] }

async function capture(
  admin: SupabaseClient, userId: string, vapiCallId: string, source: "live" | "post_call", f: LeadFields,
): Promise<CaptureResult> {
  const safe = (v: string | null) => (v ? redactCardData(v).text : null);
  const { data, error } = await admin.rpc("capture_call_lead", {
    p_user_id: userId,
    p_vapi_call_id: vapiCallId,
    p_source: source,
    p_name: safe(f.name),
    p_phone: f.phone,
    p_address: safe(f.address),
    p_problem: safe(f.problem),
  });
  if (error) throw new Error(`capture_call_lead failed: ${error.code ?? "unknown"}`);
  return data as CaptureResult;
}

/** Voice tool `capture_lead`. The call row must already exist. */
export async function toolCaptureLead(
  admin: SupabaseClient, userId: string, vapiCallId: string | undefined, args: Record<string, unknown>,
): Promise<string> {
  const unavailable = "Tell the caller the office will follow up, and continue the call.";
  if (!vapiCallId) return unavailable;
  if (!(await isAutomationEnabled(admin, userId, CALL_LEAD_AUTOMATION_SLUG))) return unavailable;
  const result = await capture(admin, userId, vapiCallId, "live", normalizeLeadFields(args));
  return liveToolReply(result.status, result.missing ?? []);
}

export interface AfterCallInput extends Omit<PostCallSignals, "alreadyCaptured" | "problem"> {
  userId: string;
  vapiCallId: string;
  extracted: unknown;
  summary: string | null;
}

/** End-of-call safety net: works even when the live tool was never called. Never throws. */
export async function captureLeadAfterCall(admin: SupabaseClient, input: AfterCallInput): Promise<CaptureResult> {
  try {
    if (!(await isAutomationEnabled(admin, input.userId, CALL_LEAD_AUTOMATION_SLUG))) {
      return { status: "skipped", reason: "disabled" };
    }
    const { data: call, error } = await admin
      .from("calls").select("lead_id").eq("user_id", input.userId).eq("vapi_call_id", input.vapiCallId).maybeSingle();
    if (error) throw new Error(`call lookup failed: ${error.code ?? "unknown"}`);
    const fields = groundLeadFields(normalizeLeadFields(input.extracted), input.transcript ?? "");
    const wanted = shouldCaptureAfterCall({ ...input, alreadyCaptured: !!call?.lead_id, problem: fields.problem });
    if (!wanted) return { status: "skipped", reason: "not_a_lead" };
    fields.problem ??= normalizeLeadFields({ problem: input.summary }).problem;
    return await capture(admin, input.userId, input.vapiCallId, "post_call", fields);
  } catch (err) {
    console.error(JSON.stringify({ event: "call_lead_capture_failed", user_id: input.userId, error: String(err) }));
    return { status: "error" };
  }
}
