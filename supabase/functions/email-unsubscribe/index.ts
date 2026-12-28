// supabase/functions/email-unsubscribe/index.ts
//
// Public unsubscribe endpoint (no JWT).
//   POST ?t=<token>  (RFC 8058 one-click, body "List-Unsubscribe=One-Click") -> unsubscribes
//   POST {token, action:"lookup"}      -> {email_masked, company} for the confirm page
//   POST {token, action:"unsubscribe"} -> unsubscribes (called by /email/unsubscribe/:token)
//   GET  ?t=<token>                    -> 302 to the app's confirm page (scanners that
//                                         GET links can't unsubscribe anyone by accident)
//
// Deploy:  supabase functions deploy email-unsubscribe --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { loadRevocationConfig } from "../_shared/compliance/revocation.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function mask(email: string): string {
  const [local, domain = ""] = email.split("@");
  return `${local.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(6, local.length - 1)))}@${domain}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const url = new URL(req.url);
  const site = (Deno.env.get("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, "");

  if (req.method === "GET") {
    const t = url.searchParams.get("t") ?? "";
    return new Response(null, { status: 302, headers: { Location: UUID_RE.test(t) ? `${site}/email/unsubscribe/${t}` : site } });
  }
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);

  let token = url.searchParams.get("t") ?? "";
  let action = "unsubscribe"; // the one-click POST carries the token in the query string
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    token = String(body.token ?? token);
    action = String(body.action ?? "unsubscribe");
  }
  if (!UUID_RE.test(token)) return json({ success: false, error: "Invalid link" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false },
  });

  try {
    if (action === "lookup") {
      const { data: r } = await admin
        .from("email_campaign_recipients")
        .select("email, unsubscribed_at, user_id")
        .eq("token", token)
        .maybeSingle();
      if (!r) {
        const { data: m } = await admin.from("marketing_campaign_enrollments")
          .select("contact_email, user_id").eq("unsubscribe_token", token).maybeSingle();
        if (!m?.contact_email) return json({ success: false, error: "This unsubscribe link isn't valid." }, 404);
        const { data: mp } = await admin.from("profiles").select("company_name").eq("id", m.user_id).maybeSingle();
        return json({ success: true, email_masked: mask(m.contact_email), company: mp?.company_name ?? null, already: false });
      }
      const { data: p } = await admin.from("profiles").select("company_name").eq("id", r.user_id).maybeSingle();
      return json({ success: true, email_masked: mask(r.email), company: p?.company_name ?? null, already: !!r.unsubscribed_at });
    }

    let { data: email, error } = await admin.rpc("email_unsubscribe", { p_token: token });
    if (!error && !email) ({ data: email, error } = await admin.rpc("marketing_unsubscribe", { p_token: token }));
    if (error) throw error;
    if (!email) return json({ success: false, error: "This unsubscribe link isn't valid." }, 404);
    // Mirror into the cross-channel revocation ledger so SMS/voice gates see it too. Best effort: the
    // email suppression above already took effect, so a failure here must not fail the unsubscribe.
    try {
      let { data: rcpt } = await admin.from("email_campaign_recipients").select("user_id").eq("token", token).maybeSingle();
      rcpt ??= (await admin.from("marketing_campaign_enrollments").select("user_id").eq("unsubscribe_token", token).maybeSingle()).data;
      if (rcpt?.user_id) {
        const cfg = loadRevocationConfig((k) => Deno.env.get(k));
        const { error: revErr } = await admin.rpc("consent_record_revocation", {
          p_owner: rcpt.user_id, p_phone: null, p_email: String(email).toLowerCase(), p_channel: "email", p_scope: cfg.scope,
          p_match_kind: "structured", p_matched: "unsubscribe_link", p_wrong_number: false,
          p_source: "email-unsubscribe", p_source_ref: token, p_window_hours: cfg.windowHours,
        });
        if (revErr) console.error("email-unsubscribe revocation ledger error", revErr.message);
      }
    } catch (e) {
      console.error("email-unsubscribe revocation ledger exception", e);
    }
    return json({ success: true, email_masked: mask(String(email)) });
  } catch (e) {
    console.error("email-unsubscribe error", e);
    return json({ success: false, error: "Something went wrong. Please try again." }, 500);
  }
});
