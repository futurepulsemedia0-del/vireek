// supabase/functions/vireek-contract-reminders/index.ts
//
// Daily contract reminder. Atomically claims the reminders that have not been e-mailed yet
// (vireek_contract_claim_reminders), and e-mails ONE digest to every Vireek staff user.
// Idempotent: a (contract, kind, deadline) is claimed once; a retry or a double trigger cannot send it twice.
// If nothing could be delivered, the claim is released so the next run retries.
//
// Auth: header X-Cron-Secret = TRUST_CRON_SECRET (scheduler), or a Vireek staff user's JWT. Not callable by customers.
// Body (optional): { "dryRun": true }  -> report what is due; nothing is claimed or sent.
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY (staff JWT path), TRUST_CRON_SECRET,
//          RESEND_API_KEY, RESEND_FROM_EMAIL (optional).
// Schedule: once a day from your external scheduler. TODO(owner): choose the time and create the schedule.
// Deploy:   supabase functions deploy vireek-contract-reminders

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { authenticate, corsHeaders, cronAuthorized, json, readJson } from "../_shared/trust/http.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { buildContractDigest, parseClaimedContracts } from "../_shared/compliance/vireekContractDigest.ts";

const MAX_STAFF = 20;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (!cronAuthorized(req)) {
    const auth = await authenticate(req);
    if (auth instanceof Response) return auth;
    if (!auth.isStaff) return json({ error: "Forbidden" }, 403);
  }

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !serviceKey) return json({ error: "Not configured" }, 500);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  const body = (await readJson(req)) ?? {};
  const dryRun = body.dryRun === true;

  try {
    if (dryRun) {
      const { data, error } = await admin.rpc("vireek_contracts_due");
      if (error) throw new Error(`due: ${error.message}`);
      return json({ ok: true, dryRun: true, due: Array.isArray(data) ? data.length : 0 });
    }

    const { data: claimedRaw, error: claimErr } = await admin.rpc("vireek_contract_claim_reminders");
    if (claimErr) throw new Error(`claim: ${claimErr.message}`);
    const claimed = parseClaimedContracts(claimedRaw);
    if (claimed.length === 0) return json({ ok: true, claimed: 0, sent: 0 });

    const releaseAll = async () => {
      const { error } = await admin.rpc("vireek_contract_release_reminders", { p_ids: claimed.map((c) => c.log_id) });
      if (error) console.error("[vireek-contract-reminders] release failed", error.message.slice(0, 120));
    };

    if (!Deno.env.get("RESEND_API_KEY")) {
      await releaseAll();
      return json({ ok: false, error: "Email is not configured; reminders stay pending." }, 503);
    }

    const digest = buildContractDigest(claimed);
    if (!digest) return json({ ok: true, claimed: 0, sent: 0 });

    const { data: staff } = await admin.from("profiles").select("id").eq("is_staff", true).limit(MAX_STAFF);
    let sent = 0;
    for (const s of staff ?? []) {
      const { data: u } = await admin.auth.admin.getUserById(s.id as string);
      const to = u?.user?.email;
      if (!to) continue;
      const r = await sendEmail(to, digest.subject, digest.html, digest.text);
      if (r.ok) sent++;
      else console.error("[vireek-contract-reminders] send failed", r.error?.slice(0, 120));
    }

    if (sent === 0) {
      await releaseAll();
      return json({ ok: false, error: "No reminder delivered; will retry on the next run." }, 502);
    }
    return json({ ok: true, claimed: claimed.length, sent, counts: digest.counts });
  } catch (err) {
    console.error("[vireek-contract-reminders]", err instanceof Error ? err.message : "unknown");
    return json({ error: "Reminder run failed" }, 500);
  }
});
