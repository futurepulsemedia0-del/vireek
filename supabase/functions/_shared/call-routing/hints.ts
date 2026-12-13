// supabase/functions/_shared/call-routing/hints.ts
//
// Collects the two inputs the routing engine needs that are not in the published flow: the caller's language and the
// department the caller asked for. Service-role client; every query is scoped by the resolved account owner.
// Never throws. Everything returned is UNTRUSTED text: the engine only uses it to select among existing options.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { findCustomerLanguage } from "../i18n/customerLanguage.ts";

export interface RoutingHints {
  language: string | null;
  departmentHint: string | null;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, max);
  return s === "" ? null : s;
};

/**
 * Language precedence: what the voice agent reported for THIS call (routing_language_hint) > language detected on this
 * call row > the customer's stored preference (by caller number). Department: only what the agent reported.
 */
export async function loadRoutingHints(
  admin: SupabaseClient,
  userId: string,
  vapiCallId: string | null,
  callerNumber: string | null,
): Promise<RoutingHints> {
  let language: string | null = null;
  let departmentHint: string | null = null;
  try {
    if (vapiCallId) {
      const { data } = await admin
        .from("calls")
        .select("routing_language_hint, routing_department_hint, detected_language_code, detected_language")
        .eq("vapi_call_id", vapiCallId)
        .eq("user_id", userId)
        .maybeSingle();
      if (data) {
        language = text(data.routing_language_hint, 60) ?? text(data.detected_language_code, 16) ?? text(data.detected_language, 60);
        departmentHint = text(data.routing_department_hint, 80);
      }
    }
    if (!language && callerNumber) {
      const found = await findCustomerLanguage(admin, userId, { phone: callerNumber });
      language = found?.language ?? null;
    }
  } catch {
    // Hints are an enhancement; missing hints just mean fewer rules can match.
  }
  return { language, departmentHint };
}
