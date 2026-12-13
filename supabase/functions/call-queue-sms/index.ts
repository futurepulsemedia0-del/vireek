// supabase/functions/call-queue-sms/index.ts
//
// One-click text from the Priority Call Queue. Same compliance posture as
// sms-send: every message goes through sendCompliantSms() (A2P 10DLC gate +
// STOP/DNC suppression). Unlike sms-send it does not need an existing
// conversation — it finds or creates the thread for this phone, so a CSR can
// text a missed caller who has never messaged in.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendCompliantSms } from "../_shared/messaging/sendSms.ts";
import { normalizePhone } from "../_shared/compliance/dncCheck.ts";
import {
  claimSend,
  handleQueueSms,
  parseQueueSmsInput,
  recordInboxMessage,
  settleSend,
} from "../_shared/callQueue/smsSend.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const callerClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    auth: { persistSession: false },
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user } } = await callerClient.auth.getUser();
  if (!user) return json({ error: "Not authenticated." }, 401);

  // Team members text on behalf of the account owner (same rule as RLS).
  const { data: ownerId } = await callerClient.rpc("get_account_owner_id");
  const accountId: string = (ownerId as string | null) ?? user.id;

   const parsed = parseQueueSmsInput(await req.json().catch(() => ({})), normalizePhone);
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });

  const outcome = await handleQueueSms(
    {
      phoneIsKnown: async (acct, phone) => {
        const { data, error } = await admin.rpc("call_queue_phone_is_known", { p_owner: acct, p_phone: phone });
        if (error) throw new Error(error.message);
        return data === true;
      },
      claim: (a) => claimSend(admin, a),
      settle: (a) => settleSend(admin, a, new Date().toISOString()),
      send: (acct, phone, body, dedupeKey) =>
        sendCompliantSms(admin, acct, phone, body, { purpose: "service", source: "call-queue-sms", dedupeKey }),
      recordInbox: (a) => recordInboxMessage(admin, a, new Date().toISOString()),
      audit: async (a) => {
        // Through the caller's client so audit_log records the real actor. No phone, no message body.
        try {
          const { error } = await callerClient.rpc("log_audit_event", {
            p_user_id: a.accountId,
            p_action: a.action,
            p_target_table: "call_queue_sms_sends",
            p_target_id: a.rowId,
            p_metadata: { item_key: a.itemKey, deferred: a.deferred, ...(a.reason ? { reason: a.reason } : {}) },
          });
          if (error) console.error("[call-queue-sms] audit failed", error.message);
        } catch (err) {
          console.error("[call-queue-sms] audit failed", err instanceof Error ? err.message : err);
        }
      },
      now: () => Date.now(),
    },
    { accountId, userId: user.id },
    parsed.value,
  );
  return json(outcome.body, outcome.status);
});
