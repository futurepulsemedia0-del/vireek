// supabase/functions/access-review-reminder/index.ts
//
// Daily reminder for the periodic access review (ACC-03). If the review of the quarter that just ended is overdue and no reminder
// went out in the last `reminder_repeat_days`, e-mails every active Vireek staff user a short message that links to /staff/access-review.
// Idempotent: access_review_claim_reminder() claims atomically, so a retry or double trigger cannot send twice. If nothing could be
// delivered, the claim is released and the next run retries.
//
// Auth: header X-Cron-Secret = TRUST_CRON_SECRET (scheduler), or a Vireek staff user's JWT. Not callable by customers.
// Body (optional): { "dryRun": true } -> report the due state only; nothing is claimed or sent.
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY (staff JWT path), TRUST_CRON_SECRET, RESEND_API_KEY,
//          RESEND_FROM_EMAIL (optional), APP_URL (optional, defaults to https://vireek.com — TODO(owner): confirm the production URL).
// Deploy:   supabase functions deploy access-review-reminder   (and add [functions.access-review-reminder] verify_jwt = false to config.toml)

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { authenticate, corsHeaders, cronAuthorized, json, readJson } from "../_shared/trust/http.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { buildReminder, parseClaim } from "../_shared/compliance/accessReviewReminder.ts";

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
  try {
    if (body.dryRun === true) {
      const { data, error } = await admin.rpc("access_review_due_state");
      if (error) throw new Error(`due_state: ${error.message}`);
      return json({ ok: true, dryRun: true, due: data });
    }

    if (!Deno.env.get("RESEND_API_KEY")) return json({ ok: false, error: "Email is not configured; nothing was claimed." }, 503);

    const { data: raw, error: claimErr } = await admin.rpc("access_review_claim_reminder");
    if (claimErr) throw new Error(`claim: ${claimErr.message}`);
    const claim = parseClaim(raw);
    if (!claim) return json({ ok: true, claimed: false, sent: 0 });

    const message = buildReminder(claim, Deno.env.get("APP_URL") ?? "https://vireek.com", Deno.env.get("STAFF_CONSOLE_URL") ?? "");
    const { data: staff } = await admin.from("profiles").select("id").eq("is_staff", true).eq("status", "active").limit(MAX_STAFF);
    let sent = 0;
    for (const s of staff ?? []) {
      const { data: u } = await admin.auth.admin.getUserById(s.id as string);
      const to = u?.user?.email;
      if (!to) continue;
      const r = await sendEmail(to, message.subject, message.html, message.text);
      if (r.ok) sent++;
      else console.error("[access-review-reminder] send failed", r.error?.slice(0, 120));
    }

    if (sent === 0) {
      const { error } = await admin.rpc("access_review_release_reminder", { p_claimed_at: claim.claimed_at, p_previous: claim.previous_reminded_at });
      if (error) console.error("[access-review-reminder] release failed", error.message.slice(0, 120));
      return json({ ok: false, error: "No reminder delivered; will retry on the next run." }, 502);
    }
    return json({ ok: true, claimed: true, sent, period: `${claim.period_year}-Q${claim.period_quarter}` });
  } catch (err) {
    console.error("[access-review-reminder]", err instanceof Error ? err.message : "unknown");
    return json({ error: "Reminder run failed" }, 500);
  }
});
