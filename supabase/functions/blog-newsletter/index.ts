// supabase/functions/blog-newsletter/index.ts
//
// Double opt-in newsletter for the blog. POST JSON { action: 'subscribe' | 'confirm' | 'unsubscribe', ... }
//
//   subscribe   { email, consent: true, consentVersion, source?, website? }  -> stores a PENDING row, emails a confirm link
//   confirm     { token }                                                      -> pending -> confirmed (token valid 48 h)
//   unsubscribe { token }                                                      -> confirmed/pending -> unsubscribed
//
// Security: service role only (tables have RLS on and no policies); confirm tokens are random 256-bit
// values stored as SHA-256 hashes; `subscribe` always answers the same way for new / existing /
// already-confirmed addresses (no email enumeration); honeypot + hourly rate limits per IP and per email.
//
// Secrets:
//   RESEND_API_KEY, RESEND_FROM_EMAIL ("Vireek <team@vireek.com>"), SITE_URL (default https://vireek.com)

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { mailFetch } from "../_shared/mail/sender.ts";

const CONSENT_TEXTS: Record<string, string> = {
  v1: "Yes, email me new Vireek articles and playbooks. I can unsubscribe at any time. See the Privacy Policy.",
};
const CONFIRM_TTL_MS = 48 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ASSET_BASE = "https://vireek.com/email";
const CONTACT_EMAIL = "team@vireek.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const fail = (message: string, status: number) => json({ success: false, message }, status);

async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function buildConfirmationHtml(to: string, confirmUrl: string, unsubscribeUrl: string): string {
  const c = esc(confirmUrl);
  const u = esc(unsubscribeUrl);
  const e = esc(to);
  return `<!DOCTYPE html>
<html lang="en" dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Confirm your Vireek subscription</title>
<!--[if mso]>
<noscript><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript>
<style>
  table { border-collapse: collapse; }
  td, p, a, h1 { font-family: Arial, Helvetica, sans-serif !important; mso-line-height-rule: exactly; }
  .serif { font-family: Georgia, 'Times New Roman', serif !important; }
</style>
<![endif]-->
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
  body { margin: 0 !important; padding: 0 !important; width: 100% !important; }
  a { text-decoration: none; }
  a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
  u + #body a, #MessageViewBody a { color: inherit; text-decoration: none; font-size: inherit; font-family: inherit; font-weight: inherit; line-height: inherit; }
  .btn:hover { background-color: #F09A7C !important; }
  .flink:hover { color: #E78363 !important; }

  @media (prefers-color-scheme: dark) {
    .bg-body { background-color: #0B0B0A !important; }
    .bg-card { background-color: #161614 !important; background-image: linear-gradient(180deg,#221B17 0%,#161614 40%) !important; border-color: #2E2D29 !important; box-shadow: 0 0 70px rgba(217,119,87,0.12) !important; }
    .glow { background-image: linear-gradient(90deg,#161614 0%,#E78363 50%,#161614 100%) !important; }
    .bg-pill { background-color: #2A1E19 !important; border-color: #4A3128 !important; color: #E78363 !important; }
    .bg-link { background-color: #0F0F0E !important; border-color: #3A2A22 !important; }
    .t-1 { color: #FAF9F5 !important; }
    .t-2 { color: #B9B7AD !important; }
    .t-3 { color: #9A988E !important; }
    .t-4 { color: #8A887E !important; }
    .t-5 { color: #7A786F !important; }
    .t-accent { color: #E78363 !important; }
    .divider { border-top-color: #2E2D29 !important; }
    .logo-light { display: none !important; }
    .logo-dark { display: block !important; width: 176px !important; height: 52px !important; max-height: none !important; overflow: visible !important; }
    .img-light { display: none !important; }
    .img-dark { display: block !important; width: 120px !important; height: 120px !important; max-height: none !important; overflow: visible !important; }
  }

  @media only screen and (max-width: 600px) {
    .email-wrapper { width: 100% !important; }
    .outer-pad { padding: 24px 12px 32px 12px !important; }
    .mp { padding-left: 24px !important; padding-right: 24px !important; }
    .headline { font-size: 28px !important; line-height: 36px !important; }
    .btn-cell { width: 100% !important; }
    .btn { display: block !important; padding-left: 0 !important; padding-right: 0 !important; }
  }
</style>
</head>
<body id="body" class="bg-body" bgcolor="#F5F3EE" style="margin:0; padding:0; background-color:#F5F3EE; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; -webkit-font-smoothing:antialiased;">

<!-- Preheader -->
<div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all; font-size:1px; line-height:1px; color:#F5F3EE;">
  One click to confirm your email and start getting Vireek playbooks. This link expires in 48 hours.
  &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847; &#8199;&#847;
</div>

<table role="presentation" class="bg-body" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F5F3EE" style="background-color:#F5F3EE;">
  <tr>
    <td class="outer-pad" align="center" style="padding:56px 16px 48px 16px;">
      <table role="presentation" class="email-wrapper" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px; max-width:560px;">

        <!-- Wordmark -->
        <tr>
          <td align="center" style="padding-bottom:14px;">
            <img class="logo-light" src="${ASSET_BASE}/vireek-logo-anim.gif" width="176" height="52" alt="Vireek" style="display:block; width:176px; height:52px; border:0; outline:none; text-decoration:none;">
            <!--[if !mso]><!-->
            <img class="logo-dark" src="${ASSET_BASE}/vireek-logo-anim-dark.gif" width="176" height="52" alt="" style="display:none; width:0; height:0; max-height:0; overflow:hidden; mso-hide:all; border:0; outline:none; text-decoration:none;">
            <!--<![endif]-->
          </td>
        </tr>

        <!-- Card -->
        <tr>
          <td class="bg-card" bgcolor="#FFFFFF" style="background-color:#FFFFFF; background-image:linear-gradient(180deg,#FFF3EC 0%,#FFFFFF 40%); border:1px solid #E7E3DA; border-radius:24px; box-shadow:0 12px 48px rgba(217,119,87,0.12);">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">

              <!-- Glow line -->
              <tr>
                <td class="glow" height="2" bgcolor="#E78363" style="height:2px; line-height:2px; font-size:0; background-color:#E78363; background-image:linear-gradient(90deg,#FFFFFF 0%,#E78363 50%,#FFFFFF 100%); border-radius:24px 24px 0 0;">&nbsp;</td>
              </tr>

              <!-- Icon -->
              <tr>
                <td align="center" style="padding:44px 44px 0 44px;">
                  <img class="img-light" src="${ASSET_BASE}/vireek-verify-anim.gif" width="120" height="120" alt="Shield with a checkmark" style="display:block; width:120px; height:120px; border:0; outline:none; text-decoration:none;">
                  <!--[if !mso]><!-->
                  <img class="img-dark" src="${ASSET_BASE}/vireek-verify-anim-dark.gif" width="120" height="120" alt="" style="display:none; width:0; height:0; max-height:0; overflow:hidden; mso-hide:all; border:0; outline:none; text-decoration:none;">
                  <!--<![endif]-->
                </td>
              </tr>

              <!-- Eyebrow -->
              <tr>
                <td class="mp" align="center" style="padding:20px 44px 0 44px;">
                  <span class="t-accent" style="display:inline-block; font-size:11px; line-height:14px; font-weight:700; letter-spacing:2.4px; text-transform:uppercase; color:#C2512B;">Newsletter</span>
                </td>
              </tr>

              <!-- Headline -->
              <tr>
                <td class="mp" align="center" style="padding:14px 44px 0 44px;">
                  <h1 class="headline serif t-1" style="margin:0; font-family:Georgia,'Times New Roman',serif; font-size:36px; line-height:44px; font-weight:700; letter-spacing:-1px; color:#141413;">Confirm your subscription</h1>
                </td>
              </tr>

              <!-- Subcopy -->
              <tr>
                <td class="mp" align="center" style="padding:14px 56px 30px 56px;">
                  <p class="t-2" style="margin:0; font-size:16px; line-height:26px; color:#5F5D55;">Thanks for your interest in Vireek articles and playbooks. Confirm your email address to finish subscribing.</p>
                </td>
              </tr>

              <!-- Confirm button -->
              <tr>
                <td class="mp" align="center" style="padding:0 44px;">
                  <table role="presentation" class="btn-cell" cellpadding="0" cellspacing="0" border="0" align="center">
                    <tr>
                      <td align="center">
                        <!--[if mso]>
                        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${c}" style="height:54px;v-text-anchor:middle;width:260px;" arcsize="26%" stroke="f" fillcolor="#E78363">
                          <w:anchorlock/>
                          <center style="color:#141413;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;">Confirm subscription</center>
                        </v:roundrect>
                        <![endif]-->
                        <!--[if !mso]><!-->
                        <a class="btn" href="${c}" target="_blank" style="display:inline-block; min-width:220px; padding:17px 32px; font-size:15px; line-height:20px; font-weight:700; letter-spacing:0.2px; color:#141413; background-color:#E78363; background-image:linear-gradient(180deg,#F09A7C 0%,#E78363 100%); border-radius:14px; box-shadow:0 8px 24px rgba(231,131,99,0.30); text-align:center;">Confirm subscription</a>
                        <!--<![endif]-->
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Expiry pill -->
              <tr>
                <td class="mp" align="center" style="padding:26px 44px 0 44px;">
                  <span class="bg-pill" style="display:inline-block; padding:7px 14px; font-size:12px; line-height:16px; font-weight:600; color:#C2512B; background-color:#FDEDE6; border:1px solid #F3CDBD; border-radius:999px;">&#9201;&nbsp; Expires in 48 hours</span>
                </td>
              </tr>

              <!-- Account -->
              <tr>
                <td class="mp" align="center" style="padding:16px 56px 0 56px;">
                  <p class="t-3" style="margin:0; font-size:13px; line-height:20px; color:#77746B;">Subscribing <strong class="t-1" style="color:#141413; font-weight:600;">${e}</strong></p>
                </td>
              </tr>

              <!-- Fallback link -->
              <tr>
                <td class="mp" style="padding:22px 44px 0 44px;">
                  <table role="presentation" class="bg-link" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF6F1" style="background-color:#FAF6F1; border:1px solid #F0D9CD; border-radius:12px;">
                    <tr>
                      <td style="padding:12px 16px;">
                        <p class="t-4" style="margin:0 0 4px 0; font-size:12px; line-height:18px; color:#77746B;">If the button does not work, copy this link into your browser:</p>
                        <p class="t-3" style="margin:0; font-size:11px; line-height:16px; color:#77746B; word-break:break-all;">${c}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>

              <!-- Security notice -->
              <tr>
                <td class="mp" style="padding:32px 44px 40px 44px;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr><td class="divider" height="1" style="height:1px; line-height:1px; font-size:0; border-top:1px solid #E7E3DA;">&nbsp;</td></tr>
                  </table>
                  <p class="t-1" style="margin:20px 0 4px 0; font-size:13px; line-height:20px; font-weight:600; color:#141413;">Didn&rsquo;t sign up?</p>
                  <p class="t-3" style="margin:0; font-size:13px; line-height:20px; color:#77746B;">You can safely ignore this email &mdash; you will not be subscribed unless you confirm. Or <a class="flink t-3" href="${u}" target="_blank" style="color:#77746B; text-decoration:underline;">opt out here</a>.</p>
                </td>
              </tr>

            </table>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td align="center" style="padding:28px 24px 0 24px;">
            <p class="t-4" style="margin:0; font-size:12px; line-height:20px; color:#77746B;">
              <a class="flink t-4" href="https://vireek.com" target="_blank" style="color:#77746B;">vireek.com</a>
              &nbsp;&middot;&nbsp;
              <a class="flink t-4" href="mailto:${CONTACT_EMAIL}" style="color:#77746B;">${CONTACT_EMAIL}</a>
            </p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:6px 24px 0 24px;">
            <p class="t-5" style="margin:0; font-size:11px; line-height:18px; color:#8F8C82;">&copy; 2026 Vireek. All rights reserved.</p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

async function sendConfirmationEmail(to: string, confirmUrl: string, unsubscribeUrl: string): Promise<boolean> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) {
    console.error("RESEND_API_KEY is not set");
    return false;
  }
  const from = Deno.env.get("RESEND_FROM_EMAIL") || "Vireek <blog@resend.dev>";
  const html = buildConfirmationHtml(to, confirmUrl, unsubscribeUrl);
  const text = `Confirm your Vireek subscription\n\nThanks for your interest in Vireek articles and playbooks. Confirm your email address to finish subscribing:\n${confirmUrl}\n\nThis link expires in 48 hours. If you did not sign up, ignore this email (you will not be subscribed unless you confirm) or opt out: ${unsubscribeUrl}\n\nvireek.com`;
  const res = await mailFetch("blog-newsletter", "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [to], subject: "Confirm your Vireek subscription", html, text }),
  });
  if (!res.ok) console.error("Resend error:", res.status, await res.text());
  return res.ok;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return fail("Method not allowed", 405);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail("Invalid request.", 400);
  }

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return fail("Server configuration error.", 500);
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const siteUrl = (Deno.env.get("SITE_URL") || "https://vireek.com").replace(/\/$/, "");
  const action = body.action;

  /* ------------------------------- subscribe ------------------------------- */
  if (action === "subscribe") {
    // Honeypot: bots fill the hidden field. Pretend success, do nothing.
    if (typeof body.website === "string" && body.website.trim() !== "") return json({ success: true });

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) return fail("Please enter a valid email address.", 400);
    const version = typeof body.consentVersion === "string" ? body.consentVersion : "";
    if (body.consent !== true || !CONSENT_TEXTS[version]) return fail("Please confirm that you want to receive our emails.", 400);
    const source = typeof body.source === "string" ? body.source.slice(0, 80) : null;

    const ip = (req.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
    const [ipKey, emailKey] = await Promise.all([sha256(`ip:${ip}`), sha256(`email:${email}`)]);
    for (const [key, limit] of [[ipKey, 8], [emailKey, 3]] as const) {
      const { data: allowed, error } = await admin.rpc("consume_blog_newsletter_rate_limit", { p_key: key, p_limit: limit });
      if (error) {
        console.error("rate limit error:", error);
        return fail("Something went wrong. Please try again in a moment.", 500);
      }
      if (!allowed) return fail("Too many attempts. Please try again in about an hour.", 429);
    }

    const { data: existing, error: selErr } = await admin
      .from("blog_subscribers")
      .select("id, status, unsubscribe_token, last_confirmation_sent_at")
      .eq("email", email)
      .maybeSingle();
    if (selErr) {
      console.error(selErr);
      return fail("Something went wrong. Please try again in a moment.", 500);
    }
    // Already confirmed: identical response, no email (prevents enumeration and mail-bombing).
    if (existing?.status === "confirmed") return json({ success: true });
    if (existing?.last_confirmation_sent_at && Date.now() - new Date(existing.last_confirmation_sent_at).getTime() < RESEND_COOLDOWN_MS) {
      return json({ success: true });
    }

    const token = randomToken();
    const fields = {
      status: "pending",
      confirm_token_hash: await sha256(token),
      confirm_expires_at: new Date(Date.now() + CONFIRM_TTL_MS).toISOString(),
      consent_text: CONSENT_TEXTS[version],
      consent_version: version,
      consent_at: new Date().toISOString(),
      source,
      unsubscribed_at: null,
      updated_at: new Date().toISOString(),
    };
    let unsubscribeToken: string;
    if (existing) {
      const { error } = await admin.from("blog_subscribers").update(fields).eq("id", existing.id);
      if (error) {
        console.error(error);
        return fail("Something went wrong. Please try again in a moment.", 500);
      }
      unsubscribeToken = existing.unsubscribe_token;
    } else {
      const { data, error } = await admin.from("blog_subscribers").insert({ email, ...fields }).select("unsubscribe_token").single();
      if (error || !data) {
        console.error(error);
        return fail("Something went wrong. Please try again in a moment.", 500);
      }
      unsubscribeToken = data.unsubscribe_token;
    }

    const sent = await sendConfirmationEmail(
      email,
      `${siteUrl}/newsletter/confirm?token=${encodeURIComponent(token)}`,
      `${siteUrl}/newsletter/unsubscribe?token=${unsubscribeToken}`,
    );
    if (!sent) return fail("We could not send the confirmation email. Please try again later.", 502);
    await admin.from("blog_subscribers").update({ last_confirmation_sent_at: new Date().toISOString() }).eq("email", email);
    return json({ success: true });
  }

  /* -------------------------------- confirm -------------------------------- */
  if (action === "confirm") {
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!token || token.length > 200) return fail("This confirmation link is invalid or has expired.", 400);
    const hash = await sha256(token);
    const { data, error } = await admin
      .from("blog_subscribers")
      .select("id, status, confirm_expires_at")
      .eq("confirm_token_hash", hash)
      .maybeSingle();
    if (error) {
      console.error(error);
      return fail("Something went wrong. Please try again in a moment.", 500);
    }
    if (!data || data.status !== "pending" || !data.confirm_expires_at || new Date(data.confirm_expires_at).getTime() < Date.now()) {
      return fail("This confirmation link is invalid or has expired. Please subscribe again.", 400);
    }
    const { error: upErr } = await admin
      .from("blog_subscribers")
      .update({ status: "confirmed", confirmed_at: new Date().toISOString(), confirm_token_hash: null, confirm_expires_at: null, updated_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("status", "pending"); // guards against double-click races
    if (upErr) {
      console.error(upErr);
      return fail("Something went wrong. Please try again in a moment.", 500);
    }
    return json({ success: true });
  }

  /* ------------------------------ unsubscribe ------------------------------ */
  if (action === "unsubscribe") {
    const token = typeof body.token === "string" ? body.token.trim() : "";
    if (!UUID_RE.test(token)) return fail("This unsubscribe link is invalid.", 400);
    const { error } = await admin
      .from("blog_subscribers")
      .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString(), confirm_token_hash: null, confirm_expires_at: null, updated_at: new Date().toISOString() })
      .eq("unsubscribe_token", token)
      .neq("status", "unsubscribed");
    if (error) {
      console.error(error);
      return fail("Something went wrong. Please try again in a moment.", 500);
    }
    return json({ success: true }); // same answer for unknown / already-unsubscribed tokens
  }

  return fail("Unknown action.", 400);
});
