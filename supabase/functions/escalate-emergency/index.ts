// supabase/functions/escalate-emergency/index.ts
//
// Records that an emergency call is being escalated to a technician/contact
// (sets calls.escalated_at + calls.escalated_to) and logs the event so a
// future step can plug in a real Twilio SMS / voice call or a Vapi outbound
// call. Intended to be called from your emergency-call workflow (Vapi tool
// call, Zapier step, or the dashboard) right after a call is flagged
// is_emergency = true — see src/pages/CallsPage.tsx.
//
// Optional secret (recommended — locks the endpoint down so only your own
// automations can trigger an escalation):
//   supabase secrets set ESCALATION_WEBHOOK_SECRET=some-long-random-string
// If set, callers must send it back as: X-Webhook-Secret: some-long-random-string
// If not set, the check is skipped (endpoint stays open, as it is today) so
// this won't break anything already wired up in Vapi/Zapier.
//
// Deploy:
//   supabase functions deploy escalate-emergency

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendCompliantSms } from "../_shared/messaging/sendSms.ts";
import { sendSms, sendVoiceCall } from "../_shared/notify/deliver.ts";
import { isAutomationEnabled } from "../_shared/automation/gate.ts";
import { startEmergencyIncident } from "../_shared/emergency/startIncident.ts";
import { checkSharedSecret } from "../_shared/http/core.ts";
import { languageKey } from "../_shared/call-routing/engine.ts";
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Webhook-Secret",
};

interface EmergencyPayload {
  call_id?: string;
  user_id?: string;
  caller_phone?: string;
  caller_name?: string;
  summary?: string;
  contact_phone?: string;
  caller_language?: string;
  address?: string;
  issue_description?: string;
  /** true = deliberate manual re-send; bypasses the one-escalation-per-call guard. */
  force?: boolean;
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  const requestId = crypto.randomUUID();

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed", requestId }, 405);
  }
  let releaseClaim: (() => Promise<void>) | null = null;
  try {
    // Optional shared-secret check. Only enforced if you've set
    // ESCALATION_WEBHOOK_SECRET, so existing no-code setups keep working
    // until you choose to lock it down.
    const expectedSecret = Deno.env.get("ESCALATION_WEBHOOK_SECRET");
    if (expectedSecret) {
      const providedSecret = req.headers.get("X-Webhook-Secret");
    if (!checkSharedSecret(expectedSecret, providedSecret)) {
        console.error(JSON.stringify({ event: "emergency_escalation_unauthorized", requestId }));
        return jsonResponse({ success: false, error: "Unauthorized", requestId }, 401);
      }
    }
    // Opt-in hardening: with ESCALATION_REQUIRE_SECRET=on the endpoint refuses to run without a configured secret.
    if (!expectedSecret && Deno.env.get("ESCALATION_REQUIRE_SECRET") === "on") {
      console.error(JSON.stringify({ event: "emergency_escalation_secret_required_but_unset", requestId }));
      return jsonResponse({ success: false, error: "Server configuration error", requestId }, 503);
    }
    let payload: EmergencyPayload;
    try {
      payload = (await req.json()) as EmergencyPayload;
    } catch {
      return jsonResponse({ success: false, error: "Invalid JSON body", requestId }, 400);
    }

    console.log(JSON.stringify({
      event: "emergency_escalation_received",
      requestId,
      call_id: payload?.call_id ?? null,
      user_id: payload?.user_id ?? null,
      fields: payload && typeof payload === "object" ? Object.keys(payload).slice(0, 20) : [],
    }));

    if (!payload.call_id) {
      return jsonResponse({ success: false, error: "Missing call_id", requestId }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      console.error("Missing Supabase environment variables");
      return jsonResponse({ success: false, error: "Server configuration error", requestId }, 500);
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    /*
      Resolve which phone number this escalation should actually go to.
      If the caller's language was detected and an active technician
      lists that language, route straight to that technician's own
      number instead of the generic contact_phone the caller sent — this
      is what lets a Spanish call go directly to a Spanish-speaking
      technician instead of just being answered in Spanish. Falls back
      to payload.contact_phone (today's behavior) whenever there's no
      language match, so nothing changes for accounts that haven't set
      languages on their technicians yet.
    */
    const { data: existingCall, error: fetchError } = await supabase
      .from("calls")
      .select("id, user_id")
      .eq("id", payload.call_id)
      .maybeSingle();

    if (fetchError) {
      console.error("Database lookup failed", fetchError);
      return jsonResponse({ success: false, error: "Failed looking up call", requestId }, 500);
    }

    if (!existingCall) {
      return jsonResponse({ success: false, error: "Call not found", requestId }, 404);
    }
    // Tenant check BEFORE any write or SMS: a caller-supplied user_id must own this call.
    if (payload.user_id && existingCall.user_id !== payload.user_id) {
      console.error(JSON.stringify({ event: "emergency_escalation_tenant_mismatch", requestId, call_id: payload.call_id }));
      return jsonResponse({ success: false, error: "Call not found", requestId }, 404);
    }
    if (!expectedSecret) {
      console.warn(JSON.stringify({ event: "emergency_escalation_secret_not_set", requestId }));
    }
    if (!(await isAutomationEnabled(supabase, existingCall.user_id, "after-hours-emergency-escalation"))) {
      return jsonResponse({ success: true, skipped: true, reason: "automation_paused", requestId }, 200);
    }

    let resolvedContactPhone = payload.contact_phone ?? null;
    let routedTechnician: { name: string | null; phone: string } | null = null;

    if (payload.caller_language) {
      // Same canonical key as the live routing engine: "es", "Spanish" and "español" are one language.
      const normalizedLanguage = languageKey(payload.caller_language);
      const { data: technicians, error: techError } = await supabase
        .from("team_members")
        .select("member_name, member_phone, languages")
        .eq("account_owner_id", existingCall.user_id)
        .eq("role", "technician")
        .eq("dispatch_enabled", true)
        .not("member_phone", "is", null);

      if (techError) {
        console.error("Technician lookup failed", techError);
      } else {
        const match = (technicians ?? []).find((t) =>
          normalizedLanguage !== null && (t.languages ?? []).some((lang: string) => languageKey(lang) === normalizedLanguage)
        );
        if (match?.member_phone) {
          resolvedContactPhone = match.member_phone;
          routedTechnician = { name: match.member_name, phone: match.member_phone };
        }
      }
    }

    const { data: updatedCall, error: updateError } = await supabase
      .from("calls")
      .update({
        escalated_at: new Date().toISOString(),
        escalated_to: resolvedContactPhone,
        detected_language: payload.caller_language ?? null,
      })
      .eq("id", payload.call_id)
      .eq("user_id", existingCall.user_id)
      .select("id, user_id")
      .maybeSingle();

    if (updateError) {
      console.error("Database update failed", updateError);
      return jsonResponse({ success: false, error: "Failed updating call escalation", requestId }, 500);
    }

    if (!updatedCall) {
      // .update().eq() matches zero rows silently instead of throwing, so
      // this check is what actually catches a bad/unknown call_id.
      return jsonResponse({ success: false, error: "Call not found", requestId }, 404);
    }

    if (payload.user_id && updatedCall.user_id !== payload.user_id) {
      // Defensive check only — the row is already updated at this point
      // since service-role writes bypass RLS. Surfacing a mismatch here
      // just makes a wrong call_id/user_id pairing visible in the logs.
      console.error(
        JSON.stringify({
          event: "emergency_escalation_user_mismatch",
          requestId,
          call_id: payload.call_id,
          expected_user_id: payload.user_id,
          actual_user_id: updatedCall.user_id,
        }),
      );
    }
    // Idempotency: one escalation per call (retries, the deterministic override, the sweep and an external webhook can
    // all arrive for the same call). force=true bypasses it. A claim ERROR (e.g. column not migrated yet) fails TOWARD
    // escalation: continue without a claim.
    if (payload.force !== true) {
      const { data: claimRows, error: claimError } = await supabase
        .from("calls")
        .update({ emergency_escalated_at: new Date().toISOString() })
        .eq("id", payload.call_id)
        .eq("user_id", existingCall.user_id)
        .is("emergency_escalated_at", null)
        .select("id");
      if (claimError) {
        console.warn(JSON.stringify({ event: "emergency_escalation_claim_unavailable", requestId }));
      } else if (!claimRows || claimRows.length === 0) {
        return jsonResponse({ success: true, skipped: true, reason: "already_escalated", requestId }, 200);
      } else {
        const claimedCallId = payload.call_id;
        const claimedUserId = existingCall.user_id;
        releaseClaim = async () => {
          await supabase.from("calls").update({ emergency_escalated_at: null }).eq("id", claimedCallId).eq("user_id", claimedUserId);
        };
      }
    }
    /*
      SMS integration — gated by A2P 10DLC approval + opt-out list.
      See _shared/messaging/sendSms.ts and _shared/compliance/a2pGate.ts.
      Kept isolated so a Twilio failure never breaks the emergency DB
      workflow above.
    */
    // Autonomous Emergency Network: no-op unless the owner switched it on; never breaks this flow.
    await startEmergencyIncident(supabase, {
      userId: updatedCall.user_id,
      source: "call",
      callId: payload.call_id,
      customerName: payload.caller_name ?? null,
      customerPhone: payload.caller_phone ?? null,
      address: payload.address ?? null,
      description: payload.issue_description ?? payload.summary ?? null,
    });
    if (resolvedContactPhone) {
      // NOTE: this call previously passed `admin`, which is not defined anywhere in this file (ReferenceError at
      // runtime whenever a contact phone resolved). The service-role client created above is `supabase`.
      const smsResult = await sendCompliantSms(
        supabase,
        updatedCall.user_id,
        resolvedContactPhone,
        `EMERGENCY: ${payload.caller_phone ?? 'Unknown caller'} — ${payload.issue_description ?? payload.summary ?? 'no details'}. Reply for details.`, { purpose: "emergency", source: "escalate-emergency" },
      );
      if (!smsResult.ok) {
        console.warn(JSON.stringify({ event: "emergency_sms_not_sent", requestId, reason: smsResult.reason, detail: smsResult.detail }));
      }
    }

    console.log(
      JSON.stringify({
        event: "emergency_ready_for_provider",
        requestId,
        technician: resolvedContactPhone,
        routed_by_language: routedTechnician ? payload.caller_language : null,
        customer: payload.caller_phone,
        issue: payload.issue_description ?? payload.summary,
      }),
    );

    // ---- On-call rotation & escalation (optional, additive — no-op if the
    // account hasn't set up a schedule, so nothing above this changes). ----
    try {
      const { data: onCallSchedule } = await supabase
        .from("on_call_schedules")
        .select("id")
        .eq("user_id", updatedCall.user_id)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();

      if (onCallSchedule) {
        const { data: tier1 } = await supabase
          .from("escalation_tiers")
          .select("team_member_id, notify_via")
          .eq("schedule_id", onCallSchedule.id)
          .eq("tier_order", 1)
          .maybeSingle();

        if (tier1) {
          const tier1MemberId =
            tier1.team_member_id ??
            (await supabase.rpc("get_current_on_call", { p_schedule_id: onCallSchedule.id })).data;

          const tier1Member = tier1MemberId
            ? (await supabase.from("team_members").select("member_phone").eq("id", tier1MemberId).maybeSingle()).data
            : null;

          const { data: escalationEvent } = await supabase
            .from("escalation_events")
            .insert({
              user_id: updatedCall.user_id,
              call_id: payload.call_id,
              schedule_id: onCallSchedule.id,
              current_tier: 1,
              last_notified_at: tier1Member?.member_phone ? new Date().toISOString() : null,
            })
            .select("ack_token")
            .maybeSingle();

          if (tier1Member?.member_phone && escalationEvent?.ack_token) {
            const ackUrl = `${(Deno.env.get("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, "")}/ack/${escalationEvent.ack_token}`;
            const alertBody = `Vireek emergency escalation (tier 1): ${payload.caller_phone ?? "Unknown caller"} — ${payload.issue_description ?? payload.summary ?? "no details"}. Tap to accept: ${ackUrl}`;
            if (tier1.notify_via === "sms" || tier1.notify_via === "both") await sendSms(tier1Member.member_phone, alertBody);
            if (tier1.notify_via === "call" || tier1.notify_via === "both") {
              await sendVoiceCall(tier1Member.member_phone, "You have an unacknowledged emergency escalation from Vireek. Please check your text messages immediately.");
            }
          }
        }
      }
    } catch (escalationError) {
      console.error(JSON.stringify({ event: "on_call_escalation_failed", requestId, error: String(escalationError) }));
    }
    // Second phase of the two-phase state: finished. Best effort; if it fails the sweep re-runs this call (at-least-once).
    try {
      await supabase.from("calls").update({ emergency_escalation_completed_at: new Date().toISOString() }).eq("id", payload.call_id).eq("user_id", existingCall.user_id);
    } catch { /* never fail the response on bookkeeping */ }
    return jsonResponse({
      success: true,
      requestId,
      message: "Emergency escalation processed",
      escalation: {
        call_id: payload.call_id,
        technician: resolvedContactPhone,
        routed_technician_name: routedTechnician?.name ?? null,
        matched_by_language: routedTechnician ? payload.caller_language ?? null : null,
      },
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "emergency_function_error",
        requestId,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    return jsonResponse({ success: false, error: "Internal server error", requestId }, 500);
  }
});
