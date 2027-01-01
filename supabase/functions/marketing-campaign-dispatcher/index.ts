// supabase/functions/marketing-campaign-dispatcher/index.ts
//
// Runs on a schedule (suggested: every 15 minutes). Sends the next due
// step for every active enrollment, reusing this project's existing
// senders — sendEmail (Resend) from _shared/notify/deliver.ts and
// sendCompliantSms (Twilio + A2P + opt-out gates) from
// _shared/messaging/sendSms.ts — instead of talking to providers directly.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { sendCompliantSms } from "../_shared/messaging/sendSms.ts";
import { gateOutbound } from "../_shared/messaging/quietHours.ts";
import { getKillSwitchGuard } from "../_shared/flags/killSwitch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/{{\s*(\w+)\s*}}/g, (_, key) => vars[key] ?? "");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
      auth: { persistSession: false },
    });

    const killSwitches = getKillSwitchGuard(admin);
    const { data: liveCampaigns, error: liveError } = await admin
      .from("marketing_campaigns")
      .select("id")
      .eq("status", "active");
    if (liveError) throw liveError;
    const liveIds = (liveCampaigns ?? []).map((c: { id: string }) => c.id);
    const nowIso = new Date().toISOString();
    const { data: due, error: dueError } = await admin
      .from("marketing_campaign_enrollments")
      .select("id, campaign_id, user_id, customer_id, lead_id, contact_email, contact_phone, current_step, unsubscribe_token")
      .eq("status", "active")
      .lte("next_send_at", nowIso)
      .in("campaign_id", liveIds)
      .limit(200);
    if (dueError) throw dueError;

    let sent = 0;
    let failed = 0;
    let completed = 0;
    let held = 0;

    for (const enrollment of due ?? []) {
      const nextStepOrder = enrollment.current_step + 1;
      const { data: step } = await admin
        .from("marketing_campaign_steps")
        .select("id, step_order, delay_hours, channel, subject, body")
        .eq("campaign_id", enrollment.campaign_id)
        .eq("step_order", nextStepOrder)
        .maybeSingle();

      if (!step) {
        await admin.from("marketing_campaign_enrollments").update({ status: "completed", next_send_at: null }).eq("id", enrollment.id);
        completed += 1;
        continue;
      }

      if (step.channel === "sms" && (await killSwitches.isStopped("sms_campaigns", enrollment.user_id))) continue;
      const name = await resolveContactName(admin, enrollment);
      const vars = { name: name ?? "there" };
      const body = fillTemplate(step.body, vars);

      const gateTo = step.channel === "email" ? enrollment.contact_email : step.channel === "sms" ? enrollment.contact_phone : null;
      if (gateTo) {
        const gate = await gateOutbound(admin, enrollment.user_id, {
          channel: step.channel, to: gateTo, purpose: "marketing", customerId: enrollment.customer_id, source: "marketing-campaign-dispatcher",
        });
        if (!gate.proceed) {
          await admin.from("marketing_campaign_enrollments").update({ next_send_at: gate.sendAt }).eq("id", enrollment.id);
          held += 1;
          continue;
        }
      }
      let sendResult: { ok: boolean; error?: string } | { ok: true; sid: string } | { ok: false; reason: string; detail?: string };

      if (step.channel === "email" && enrollment.contact_email) {
        sendResult = await sendEmail(
              enrollment.contact_email,
              fillTemplate(step.subject ?? "", vars),
              `<p>${body}</p><p><a href="${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe?t=${enrollment.unsubscribe_token}">Unsubscribe</a></p>`,
              `${body}\n\nUnsubscribe: ${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe?t=${enrollment.unsubscribe_token}`,
              undefined,
              {
                "List-Unsubscribe": `<${Deno.env.get("SUPABASE_URL")}/functions/v1/email-unsubscribe?t=${enrollment.unsubscribe_token}>`,
                "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
              },
            );
      } else if (step.channel === "sms" && enrollment.contact_phone) {
        sendResult = await sendCompliantSms(admin, enrollment.user_id, enrollment.contact_phone, body, {
  purpose: "marketing",
  skipQuietHours: true,
  source: "marketing-campaign-dispatcher"
});
      } else {
        sendResult = { ok: false, error: `No ${step.channel} contact info on this enrollment` };
      }
      // Fraud guard refusal that clears later (daily cap, outage): hold THIS step until then instead of failing it,
      // and never re-attempt on the next tick. Refusals a retry cannot fix fall through and are recorded as failed.
      const guardBlock = (sendResult as { block?: { retryable: boolean; retryAt: string | null } }).block;
      if (!sendResult.ok && guardBlock?.retryable && guardBlock.retryAt) {
        await admin.from("marketing_campaign_enrollments").update({ next_send_at: guardBlock.retryAt }).eq("id", enrollment.id);
        held += 1;
        continue;
      }

      await admin.from("marketing_campaign_sends").insert({
        enrollment_id: enrollment.id,
        step_id: step.id,
        user_id: enrollment.user_id,
        channel: step.channel,
        status: sendResult.ok ? "sent" : "failed",
        provider_ref: "sid" in sendResult ? sendResult.sid : null,
        error: sendResult.ok ? null : ("error" in sendResult ? sendResult.error : sendResult.detail) ?? "unknown",
      });

      if (sendResult.ok) sent += 1;
      else failed += 1;

      const { data: followingStep } = await admin
        .from("marketing_campaign_steps")
        .select("delay_hours")
        .eq("campaign_id", enrollment.campaign_id)
        .eq("step_order", nextStepOrder + 1)
        .maybeSingle();

      if (followingStep) {
        await admin
          .from("marketing_campaign_enrollments")
          .update({ current_step: nextStepOrder, next_send_at: new Date(Date.now() + followingStep.delay_hours * 3_600_000).toISOString() })
          .eq("id", enrollment.id);
      } else {
        await admin
          .from("marketing_campaign_enrollments")
          .update({ current_step: nextStepOrder, status: "completed", next_send_at: null })
          .eq("id", enrollment.id);
        completed += 1;
      }
    }

    return new Response(JSON.stringify({ ok: true, processed: due?.length ?? 0, sent, failed, completed, held }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("marketing-campaign-dispatcher error", err);
    return new Response(JSON.stringify({ ok: false, error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// deno-lint-ignore no-explicit-any
async function resolveContactName(admin: any, enrollment: { customer_id: string | null; lead_id: string | null }): Promise<string | null> {
  if (enrollment.customer_id) {
    const { data } = await admin.from("customers").select("name").eq("id", enrollment.customer_id).maybeSingle();
    return data?.name ?? null;
  }
  if (enrollment.lead_id) {
    const { data } = await admin.from("leads").select("name").eq("id", enrollment.lead_id).maybeSingle();
    return data?.name ?? null;
  }
  return null;
}
