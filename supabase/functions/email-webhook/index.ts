// Inbound mail for the tenant aliases "<profiles.inbound_email_token>[+tag]@<INBOUND_EMAIL_DOMAIN>".
//
// Two accepted senders, both at the same URL:
//   1. Resend Inbound (email.received), authenticated by its Svix signature
//      (RESEND_INBOUND_WEBHOOK_SECRET). The body is fetched with RESEND_API_KEY.
//   2. A custom relay posting { to, from, from_name?, subject?, text?, html?, headers?, message_id? }
//      with EMAIL_WEBHOOK_SECRET as ?secret= or the x-webhook-secret header.
//
// A failed delivery answers 5xx so the sender retries; retries are deduplicated per message and tenant.
// Setup (MX, secrets, rollback): docs/inbound-email.md
//
// Deploy: supabase functions deploy email-webhook --no-verify-jwt

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { checkSharedSecret, HttpError } from "../_shared/http/core.ts";
import { readBoundedText } from "../_shared/http/zodRequest.ts";
import { guardPublic } from "../_shared/http/publicGuardDeno.ts";
import { dbWebhookEventStore, runOnce, sha256Hex } from "../_shared/http/webhookGuard.ts";
import { verifySvix } from "../_shared/email-campaigns/svix.ts";
import {
  type AliasTarget,
  fetchReceivedEmail,
  fromRelayPayload,
  fromResend,
  type InboundEmail,
  MAX_BODY_BYTES,
  selectAliases,
} from "../_shared/inbound-email/core.ts";
import { runAutoReplyInBackground } from "../_shared/autoReply/runtime.ts";
import { handleMarketplaceEmail } from "../_shared/lead-marketplace/emailEntry.ts";
import { createDeps } from "../_shared/lead-marketplace/runtime.ts";
import { handleThirdPartyEmail } from "../_shared/third-party-intake/emailEntry.ts";
import { handleFmPortalEmail } from "../_shared/fm-ingest/emailEntry.ts";
import { recordLanguageFromMessage } from "../_shared/i18n/customerLanguage.ts";
import { recordInboundRevocation } from "../_shared/compliance/consentChecks.ts";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Stores one message for one tenant. Throws only while nothing user-visible has been written. */
async function deliver(admin: SupabaseClient, mail: InboundEmail, ownerId: string, localPart: string): Promise<Response> {
    const { from, fromName, subject, text, html } = mail;
    const profile = { id: ownerId };

    const { data: es, error: esError } = await admin.from("email_settings").select("inbound_enabled").eq("user_id", profile.id).maybeSingle();
    if (esError) throw new Error(`email_settings lookup failed: ${esError.message}`);
    if (es && es.inbound_enabled === false) {
      console.warn(JSON.stringify({ event: "email_webhook_inbound_disabled", ownerId }));
      return json({ received: true });
    }

    // Cross-channel revocation from an email reply ("unsubscribe", "stop emailing me", ...). Never blocks intake.
    try {
      const rev = await recordInboundRevocation(
        { ownerId: profile.id, channel: "email", text, subject, email: from.toLowerCase(), source: "email-webhook" },
        { admin, getEnv: (k) => Deno.env.get(k) },
      );
      if (rev.revoked && !rev.recorded) console.error(JSON.stringify({ event: "email_revocation_not_recorded", error: rev.error }));
    } catch (e) {
      console.error(JSON.stringify({ event: "email_revocation_failed", error: e instanceof Error ? e.message : String(e) }));
    }

    const thirdParty = await handleThirdPartyEmail(admin, {
      userId: profile.id,
      toLocalPart: localPart,
      from,
      subject,
      text: text || null,
      html,
    });
    if (thirdParty.handled) return json({ received: true });

    const fmPortal = await handleFmPortalEmail(admin, { userId: profile.id, toLocalPart: localPart, from, subject, text: text || null, html });
    if (fmPortal.handled) return json({ received: true });

    const marketplace = await handleMarketplaceEmail(createDeps(admin), {
      userId: profile.id,
      toLocalPart: localPart,
      from,
      subject,
      text: text || null,
      html,
      receivedAtMs: Date.now(),
    });
    if (marketplace.handled) return json({ received: true });
    const { data: conversation, error: conversationError } = await admin
      .from("email_conversations")
      .upsert(
        // customer_name only when known, so a nameless reply never erases a stored name.
        { user_id: profile.id, customer_email: from, ...(fromName ? { customer_name: fromName } : {}), subject, unread: true, last_message_at: new Date().toISOString() },
        { onConflict: "user_id,customer_email" },
      )
      .select("id")
      .single();

    if (conversationError || !conversation) throw new Error("Failed to upsert email_conversations");

    const { data: inboundMsg, error: messageError } = await admin.from("email_messages").insert({
      conversation_id: conversation.id,
      direction: "inbound",
      subject,
      body_text: text || "(no text content)",
      body_html: html,
    }).select("id").single();
    if (messageError || !inboundMsg) throw new Error("Failed to insert email_messages");

    // The message is stored: nothing below may fail the request, or a retry would duplicate it.
    try {
      await recordLanguageFromMessage(admin, profile.id, { email: from }, text);
      const ownDomain = Deno.env.get("INBOUND_EMAIL_DOMAIN")?.trim().toLowerCase();
      // No auto-reply to our own aliases (loop) or to a sender that failed DMARC (spoofed: backscatter).
      if (mail.dmarc !== "fail" && !(ownDomain && from.endsWith(`@${ownDomain}`))) {
        await runAutoReplyInBackground(admin, {
          userId: profile.id, channel: "email", conversationId: conversation.id,
          inboundMessageId: inboundMsg.id, text, subject, senderAddress: from,
          headers: mail.headers,
          customerLabel: fromName || from,
        });
      }
    } catch (e) {
      console.error(JSON.stringify({ event: "email_webhook_followup_failed", error: e instanceof Error ? e.message : String(e) }));
    }

    return json({ received: true });
}

/** Routes one message to every tenant alias among its recipients, exactly once per (dedupeKey, tenant). */
async function route(admin: SupabaseClient, mail: InboundEmail, targets: AliasTarget[], dedupeKey: string | null): Promise<Response> {
  if (!targets.length) {
    console.warn(JSON.stringify({ event: "email_webhook_no_alias_recipient" }));
    return json({ received: true });
  }
  let status = 200;
  for (const { token, localPart } of targets) {
    const { data: profile, error } = await admin.from("profiles").select("id").eq("inbound_email_token", token).maybeSingle();
    if (error) throw new Error(`profile lookup failed: ${error.message}`);
    if (!profile) {
      // The token is a capability: never log it.
      console.warn(JSON.stringify({ event: "email_webhook_unknown_alias" }));
      continue;
    }
    const handle = () => deliver(admin, mail, profile.id, localPart);
    const res = dedupeKey
      ? await runOnce({ store: dbWebhookEventStore(admin), provider: "email-inbound", eventId: `${dedupeKey}:${profile.id}` }, handle)
      : await handle();
    if (res.status >= 400) status = Math.max(status, res.status);
  }
  return status === 200 ? json({ received: true }) : json({ error: "Delivery incomplete" }, status);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Only failed authentication is rate limited, so real mail is never throttled.
  const unauthorized = async () =>
    (await guardPublic(req, { endpoint: "email-webhook-auth", limit: 30, windowSeconds: 60, failClosed: false })) ??
      json({ error: "Unauthorized" }, 401);

  const svixId = req.headers.get("svix-id");
  if (!svixId) {
    const provided = req.headers.get("x-webhook-secret") ?? new URL(req.url).searchParams.get("secret");
    if (!checkSharedSecret(Deno.env.get("EMAIL_WEBHOOK_SECRET"), provided)) return await unauthorized();
  }

  try {
    // Stops reading at the cap, also for chunked bodies that declare no length.
    const raw = await readBoundedText(req, MAX_BODY_BYTES);

    if (svixId) {
      const secret = Deno.env.get("RESEND_INBOUND_WEBHOOK_SECRET");
      const authentic = !!secret && await verifySvix(
        secret,
        { id: svixId, timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") },
        raw,
      );
      if (!authentic) return await unauthorized();
    }

    let payload: { type?: unknown; data?: { email_id?: unknown }; message_id?: unknown };
    try {
      payload = JSON.parse(raw);
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    if (!payload || typeof payload !== "object") return json({ error: "Invalid JSON" }, 400);

    const domain = Deno.env.get("INBOUND_EMAIL_DOMAIN")?.trim().toLowerCase();
    let mail: InboundEmail | null;
    let dedupeKey: string | null = null;

    if (svixId) {
      if (payload.type !== "email.received") return json({ received: true });
      const apiKey = Deno.env.get("RESEND_API_KEY");
      if (!domain || !apiKey) {
        console.error(JSON.stringify({ event: "email_webhook_not_configured" }));
        return json({ error: "Inbound email is not configured" }, 503);
      }
      const emailId = String(payload.data?.email_id ?? "");
      // Do not spend an API call on mail that is not addressed to the inbound domain.
      const preview = fromResend(payload.data, {});
      if (preview && !selectAliases(preview.recipients, domain).length) return json({ received: true });
      mail = fromResend(payload.data, await fetchReceivedEmail(emailId, apiKey));
      dedupeKey = `resend:${emailId}`;
    } else {
      mail = fromRelayPayload(payload);
      // The mail's own Message-ID deduplicates relays that send no message_id field.
      const messageId = (typeof payload.message_id === "string" && payload.message_id.trim()) || mail?.headers?.["message-id"]?.trim();
      if (messageId) dedupeKey = `relay:${await sha256Hex(messageId)}`;
    }

    if (!mail) return json({ received: true });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      { auth: { persistSession: false } },
    );
    return await route(admin, mail, selectAliases(mail.recipients, domain), dedupeKey);
  } catch (error) {
    if (error instanceof HttpError && error.code === "payload_too_large") return json({ error: "Payload too large" }, 413);
    console.error(JSON.stringify({ event: "email_webhook_failed", error: error instanceof Error ? error.message : String(error) }));
    return json({ error: "Temporary failure" }, 500);
  }
});
