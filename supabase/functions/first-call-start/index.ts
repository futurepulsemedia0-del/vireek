// supabase/functions/first-call-start/index.ts
//
// "Call Sarah now": rings the OWNER's phone with their own Sarah assistant via Vapi.
//   Owner (Authorization: Bearer <jwt>)
//     {action:"start", phone?:string, channel?:"phone"|"browser", notify_when_ready?:boolean}
//     {action:"cancel", session_id}
//   Cron  (header X-Cron-Secret = FIRST_CALL_CRON_SECRET), body {action:"sweep"}
//     texts owners who opted in ("text me when ready") once their number is live.
//
// Security: the caller's identity comes from the JWT; the tenant is the ACCOUNT OWNER id resolved server-side
// (a team member can never ring a number on another account). The destination is validated, allow-listed,
// premium-rate-blocked and rate-limited (3/hour, 8/day) BEFORE Vapi is called, and is never stored or logged
// in full. One in-flight session per account (unique index) makes a double click idempotent.
//
// Progress (ringing / answered / transcript / booking) is NOT written here: DB triggers advance the session from
// the live_calls / calls / jobs rows the existing vapi-webhook already writes (see the migration).
//
// Secrets: VAPI_PRIVATE_KEY (already used by outbound-dialer), FIRST_CALL_CRON_SECRET (sweep only),
//          FIRST_CALL_ALLOWED_CODES (optional, comma list of calling codes without +).
// NOT LIVE-VERIFIED against Vapi: confirm one real ring-back before release (see the verification checklist).

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendSms } from "../_shared/notify/deliver.ts";
import { loadVoiceOverride } from "../_shared/voice/voiceOverride.ts";
import { outboundDisclosureVariables, registerOutboundDisclosure } from "../_shared/ai-disclosure/outbound.ts";
import { asFraudDb, blockedBody, gateDestinationOnly } from "../_shared/fraud/outboundGate.ts";
import { isAuthorizedCaller } from "../_shared/synthetic/auth.ts";
import { DEFAULT_ALLOWED_CODES } from "../_shared/first-call/logic.ts";
import { browserEvent, cancel, refresh, start, sweep, type Deps } from "../_shared/first-call/handler.ts";
import { supabaseStore } from "../_shared/first-call/store.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Cron-Secret",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
  "id,channel,status,failure_code,phone_calling_code,phone_last4,notify_when_ready,signup_at,requested_at,ringing_at,answered_at,first_transcript_at,booking_at,completed_at,call_id,job_id";

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const allowedCodes = () => {
  const extra = (Deno.env.get("FIRST_CALL_ALLOWED_CODES") ?? "").split(",").map((s) => s.trim().replace(/\D/g, "")).filter(Boolean);
  return [...new Set([...DEFAULT_ALLOWED_CODES, ...extra])];
};

const VAPI_CALL_URL = "https://api.vapi.ai/call";

async function hashDestination(e164: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`first-call:${e164}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

function buildDeps(admin: SupabaseClient): Deps {
  const vapiKey = Deno.env.get("VAPI_PRIVATE_KEY") ?? "";
  const auth = { Authorization: `Bearer ${vapiKey}` };
  return {
    store: supabaseStore(admin),
    allowedCodes: allowedCodes(),
    phoneEnabled: vapiKey !== "" && Deno.env.get("FIRST_CALL_KILL_SWITCH") !== "1",
    hashDestination,
    // Destination policy only: premium / unroutable / not-allowed numbers must never reach the provider.
    async gate(ownerId, e164, source) {
      const g = await gateDestinationOnly(asFraudDb(admin), ownerId, e164, source);
      return g.allowed
        ? { ok: true, e164: g.e164, maxSeconds: g.maxCallSeconds ?? null }
        : { ok: false, status: g.blocked.httpStatus, body: blockedBody(g.blocked), retryable: g.blocked.retryable };
    },
    async placeCall({ ownerId, to, maxSeconds, assistant }) {
      const res = await fetch(VAPI_CALL_URL, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          assistantId: assistant.assistantId,
          phoneNumberId: assistant.phoneNumberId,
          customer: { number: to },
          assistantOverrides: {
            ...(await loadVoiceOverride(admin, ownerId)),
            maxDurationSeconds: maxSeconds,
            variableValues: await outboundDisclosureVariables(admin, ownerId, {
              customer_name: "you", call_purpose: "first_call_demo",
              company_name: assistant.company || "your business", assistant_name: assistant.assistantName || "Sarah",
              industry: assistant.industry || "home services",
            }),
          },
        }),
      });
      if (!res.ok) {
        console.error(JSON.stringify({ event: "first_call_provider_rejected", status: res.status }));
        return { ok: false, failure: res.status === 429 ? "rate_limited" : "provider_error" };
      }
      const v = (await res.json()) as { id?: string };
      if (!v.id) return { ok: false, failure: "provider_error" };
      await registerOutboundDisclosure(admin, { userId: ownerId, vapiCallId: v.id });
      return { ok: true, callId: v.id };
    },
    async hangUp(callId) {
      try {
        const lookup = await fetch(`${VAPI_CALL_URL}/${encodeURIComponent(callId)}`, { headers: auth, signal: AbortSignal.timeout(8000) });
        if (!lookup.ok) return false;
        const raw = ((await lookup.json()) as { monitor?: { controlUrl?: string } }).monitor?.controlUrl;
        if (!raw) return false;
        const url = new URL(raw);
        if (url.protocol !== "https:" || !url.hostname.endsWith(".vapi.ai")) return false;
        const res = await fetch(url.toString(), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "end-call" }),
          signal: AbortSignal.timeout(8000),
        });
        return res.ok;
      } catch {
        return false;
      }
    },
    async fetchCall(callId) {
      const res = await fetch(`${VAPI_CALL_URL}/${encodeURIComponent(callId)}`, { headers: auth, signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const c = (await res.json()) as { status?: string; endedReason?: string };
      return c.status ? { status: c.status, endedReason: c.endedReason ?? null } : null;
    },
    async sendReadySms(e164) {
      const base = (Deno.env.get("SITE_URL") ?? "https://app.vireek.com").replace(/\/$/, "");
      return (await sendSms(e164, `Vireek: your Sarah number is ready. Hear her answer your phone: ${base}/onboarding/first-call Reply STOP to opt out.`)).ok;
    },
  };
}

/** Account owner from the canonical membership function; teammates also need integration-management rights. */
async function resolveOwner(token: string): Promise<{ status: 401 | 403 } | { ownerId: string }> {
  const caller = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: u } = await caller.auth.getUser(token);
  if (!u.user) return { status: 401 };
  const { data: ownerId, error } = await caller.rpc("get_account_owner_id");
  if (error || typeof ownerId !== "string" || !ownerId) return { status: 403 };
  if (ownerId !== u.user.id) {
    const { data: allowed } = await caller.rpc("can_manage_integrations");
    if (allowed !== true) return { status: 403 };
  }
  return { ownerId };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json({ error: "bad_request" }, 400);
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    if (body.action === "sweep") {
      const secret = Deno.env.get("FIRST_CALL_CRON_SECRET") ?? "";
      const legacy = secret !== "" && safeEqual(secret, req.headers.get("X-Cron-Secret") ?? "");
      if (!legacy && !isAuthorizedCaller(req)) return json({ error: "unauthorized" }, 401);
      const r = await sweep(buildDeps(admin));
      return json(r.body, r.status);
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "not_authenticated" }, 401);
    const who = await resolveOwner(token);
    if ("status" in who) return json({ error: who.status === 401 ? "not_authenticated" : "not_allowed" }, who.status);

    const action = body.action === "start" ? start : body.action === "cancel" ? cancel : body.action === "browser_event" ? browserEvent : body.action === "refresh" ? refresh : null;
    if (!action) return json({ error: "bad_request" }, 400);
    const r = await action(buildDeps(admin), who.ownerId, body);
    return json(r.body, r.status);
  } catch (e) {
    console.error(JSON.stringify({ event: "first_call_failed", action: String(body.action), error: e instanceof Error ? e.message : "unknown" }));
    return json({ error: "server_error" }, 500);
  }
});
