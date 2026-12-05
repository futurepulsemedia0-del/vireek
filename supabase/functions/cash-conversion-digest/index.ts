// supabase/functions/cash-conversion-digest/index.ts
//
// Weekly Cash Conversion owner digest. Read-only: it never changes invoices or contacts customers.
//
// POST + header x-cc-cron-secret = CC_DIGEST_CRON_SECRET (>=16 chars), e.g. Mondays 07:00 UTC  -> sends digests.
// GET  ?unsubscribe=<uuid>            -> confirmation page (a GET never changes anything, so mail scanners are harmless).
// POST form field "token" (no secret) -> performs the unsubscribe.
//
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, CC_DIGEST_CRON_SECRET, RESEND_API_KEY, RESEND_FROM_EMAIL (optional).
// config.toml:  [functions.cash-conversion-digest]  verify_jwt = false
// Deploy: supabase functions deploy cash-conversion-digest
//
// Idempotent: one row per tenant + recipient + ISO week in cc_digest_log (unique key). A failed send releases its claim
// so the next run retries. Not live-verified.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { cronSecretMatches } from "../_shared/growth/auth.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { renderDigest, weeklyDigestKey, type DigestLang, type DigestPayload } from "../_shared/cash-conversion/digest.ts";

interface Target { user_id: string; email: string; unsubscribe_token: string; lang: string; timezone: string }

const MAX_TENANTS_PER_RUN = 200;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const page = (body: string, status = 200) =>
  new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Vireek</title><body style="font-family:Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 16px">${body}</body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
    },
  });

function admin() {
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) return null;
  return { url, client: createClient(url, key, { auth: { persistSession: false } }) };
}

async function sendAll(): Promise<Response> {
  const a = admin();
  if (!a) return json({ error: "Not configured" }, 500);
  const { data, error } = await a.client.rpc("cc_digest_targets");
  if (error) return json({ error: "targets_failed" }, 500);
  const targets = (data ?? []) as Target[];

  const byTenant = new Map<string, Target[]>();
  for (const t of targets) byTenant.set(t.user_id, [...(byTenant.get(t.user_id) ?? []), t]);

  const now = new Date().toISOString();
  const stats = { tenants: 0, sent: 0, skipped: 0, failed: 0 };
  for (const [owner, recipients] of [...byTenant.entries()].slice(0, MAX_TENANTS_PER_RUN)) {
    stats.tenants += 1;
    const { data: payload, error: pErr } = await a.client.rpc("cc_digest_payload", { p_owner: owner, p_as_of: now });
    if (pErr) { stats.failed += recipients.length; console.error("payload_failed", owner); continue; }
    if (!payload) { stats.skipped += recipients.length; continue; }

    for (const r of recipients) {
      const key = weeklyDigestKey(owner, r.email, now, r.timezone);
      const { data: claim, error: cErr } = await a.client.from("cc_digest_log")
        .upsert({ user_id: owner, recipient_email: r.email, idempotency_key: key, status: "claimed" }, { onConflict: "idempotency_key", ignoreDuplicates: true })
        .select("id");
      if (cErr) { stats.failed += 1; continue; }
      if (!claim || claim.length === 0) { stats.skipped += 1; continue; }

      const lang: DigestLang = r.lang === "fa" ? "fa" : "en";
      const unsubUrl = `${a.url}/functions/v1/cash-conversion-digest?unsubscribe=${r.unsubscribe_token}`;
      const mail = renderDigest(payload as DigestPayload, lang, unsubUrl);
      const res = await sendEmail(r.email, mail.subject, mail.html, mail.text);
      if (res.ok) {
        await a.client.from("cc_digest_log").update({ status: "sent", sent_at: new Date().toISOString() }).eq("idempotency_key", key);
        stats.sent += 1;
      } else {
        await a.client.from("cc_digest_log").delete().eq("idempotency_key", key); // release so the next run retries
        stats.failed += 1;
      }
    }
  }
  return json({ ok: true, ...stats });
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);

  if (req.method === "GET") {
    const token = url.searchParams.get("unsubscribe") ?? "";
    if (!UUID_RE.test(token)) return page("<p>This link is not valid.</p>", 400);
    return page(`<h1 style="font-size:20px">Stop the weekly cash report?</h1><form method="post"><input type="hidden" name="token" value="${token}"><button type="submit" style="padding:10px 16px">Yes, unsubscribe me</button></form>`);
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secretHeader = req.headers.get("x-cc-cron-secret");
  if (secretHeader !== null) {
    if (!cronSecretMatches(secretHeader, Deno.env.get("CC_DIGEST_CRON_SECRET") ?? "")) return json({ error: "Unauthorized" }, 401);
    try { return await sendAll(); } catch { return json({ error: "digest_failed" }, 500); }
  }

  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/x-www-form-urlencoded")) return json({ error: "Unauthorized" }, 401);
  const token = String((await req.formData()).get("token") ?? "");
  if (!UUID_RE.test(token)) return page("<p>This link is not valid.</p>", 400);
  const a = admin();
  if (!a) return page("<p>Temporarily unavailable.</p>", 500);
  const { error } = await a.client.rpc("cc_digest_unsubscribe", { p_token: token });
  if (error) return page("<p>Something went wrong. Please try again.</p>", 500);
  return page("<p>Done. You will no longer receive this report.</p>");
});
