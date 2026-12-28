import { applyFooter, brandedFrom, type EmailBrand } from "../branding/brand.ts";
import { mailFetch } from "../mail/sender.ts";
// Shared SMS (Twilio) + email (Resend) senders for transactional
// messages triggered outside a live call. Sarah's in-call SMS/email
// goes through Vapi directly — this is only for things the app itself
// sends later (payment links, reminders).

export async function sendSms(to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_FROM_NUMBER");
  if (!sid || !token || !from) {
    return { ok: false, error: "SMS isn't configured yet (missing TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER)." };
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

export async function sendVoiceCall(to: string, message: string): Promise<{ ok: boolean; error?: string }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_FROM_NUMBER");
  if (!sid || !token || !from) {
    return { ok: false, error: "Voice calling isn't configured yet (missing TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM_NUMBER)." };
  }
  const twiml = `<Response><Say voice="Polly.Matthew">${message.replace(/&/g, "and")}</Say></Response>`;
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Calls.json`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ To: to, From: from, Twiml: twiml }),
  });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  brand?: EmailBrand,
  headers?: Record<string, string>,
): Promise<{ ok: boolean; error?: string }> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const platformFrom = Deno.env.get("RESEND_FROM_EMAIL") || "Vireek <onboarding@resend.dev>";
  if (!apiKey) return { ok: false, error: "Email isn't configured yet (missing RESEND_API_KEY)." };
  const body = brand ? applyFooter(html, text, brand) : { html, text };
  const res = await mailFetch("notify", "https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: brandedFrom(brand, platformFrom),
      to: [to],
      subject,
      html: body.html,
      text: body.text,
      ...(brand?.replyTo ? { reply_to: brand.replyTo } : {}),
      ...(headers ? { headers } : {}),
    }),
  });
  if (!res.ok) return { ok: false, error: await res.text() };
  return { ok: true };
}
