// supabase/functions/ethics-report/index.ts
//
// Public (unauthenticated, verify_jwt = false) intake behind /speak-up. One function, three POST JSON actions:
//
//   { action: "availability" }                          -> { ok, open }   is the channel staffed right now?
//   { action: "submit", category, description, ... }    -> { ok, caseRef, accessCode }
//   { action: "status", caseRef, accessCode }           -> { ok, status, outcome, ..., feedback }
//
// Security model
//   * No session by design: people who report a concern may be afraid of being identified. The reporter's only
//     credential is the access code returned once by `submit`; only SHA-256 of it is stored.
//   * The IP address is used for rate limiting only, as a salted hash inside the existing limiter
//     (publicGuard.ts). It is never written to a report. Request bodies are never logged.
//   * Fail closed: when no active case handler exists, `submit` is refused (503) so a report is never accepted
//     into a queue that nobody reads. The page uses `availability` to show the other routes instead of the form.
//   * All data access goes through service_role-only RPCs (migration 20290315000000_ethics_reports.sql).
//   * Strict schema (unknown fields rejected), 48 KB body cap, honeypot, CORS allowlist (not "*").
//   * Wrong access code and unknown case reference are indistinguishable (same 404 body).
//   * The notice to handlers carries only the case reference, never report content.
// Deploy: supabase functions deploy ethics-report --no-verify-jwt

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { corsHeadersFor } from "../_shared/http/core.ts";
import { guardPublic } from "../_shared/http/publicGuardDeno.ts";
import { parseBody, tryGuard } from "../_shared/http/zodRequest.ts";
import { sendEmail } from "../_shared/notify/deliver.ts";
import {
  ethicsBodySchema,
  generateAccessCode,
  handlerNoticeEmail,
  hashAccessCode,
  normalizeAccessCode,
} from "../_shared/ethics/ethicsReport.ts";

const MAX_BODY_BYTES = 48_000;
const HOUR = 3600;
const ALLOWED_ORIGINS = (Deno.env.get("ETHICS_ALLOWED_ORIGINS") ?? "https://vireek.com,https://www.vireek.com")
  .split(",").map((s) => s.trim()).filter(Boolean);

function reply(cors: Record<string, string>, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  const cors = corsHeadersFor(req, { allowedOrigins: ALLOWED_ORIGINS, methods: ["POST", "OPTIONS"] });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(cors, { ok: false, code: "method_not_allowed", message: "Method not allowed." }, 405);

  // Coarse per-client limit first, before reading the body. Writes are involved: fail closed.
  const coarse = await guardPublic(req, { endpoint: "ethics-report", limit: 60, windowSeconds: 60, failClosed: true, headers: cors });
  if (coarse) return coarse;

  const parsed = await tryGuard(req, cors, () => parseBody(req, ethicsBodySchema, { maxBytes: MAX_BODY_BYTES }));
  if (!parsed.ok) return parsed.response;
  const body = parsed.value;

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !key) return reply(cors, { ok: false, code: "not_configured", message: "This service isn't configured yet." }, 503);
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // ------------------------------------------------------------------ availability
  if (body.action === "availability") {
    const { data, error } = await admin.rpc("ethics_channel_open");
    if (error) return reply(cors, { ok: false, code: "unavailable", message: "Please try again shortly." }, 503);
    return reply(cors, { ok: true, open: data === true });
  }

  // ------------------------------------------------------------------ status
  if (body.action === "status") {
    const tight = await guardPublic(req, { endpoint: "ethics-report-status", limit: 10, windowSeconds: HOUR, failClosed: true, scope: body.caseRef, headers: cors })
      ?? await guardPublic(req, { endpoint: "ethics-report-status-ip", limit: 30, windowSeconds: HOUR, failClosed: true, headers: cors });
    if (tight) return tight;

    const code = normalizeAccessCode(body.accessCode);
    const notFound = () => reply(cors, { ok: false, code: "not_found", message: "We could not find a report with that reference and access code." }, 404);
    if (!code) return notFound();
    const { data, error } = await admin.rpc("ethics_reporter_status", { p_case_ref: body.caseRef, p_token_hash: await hashAccessCode(code) });
    if (error) return reply(cors, { ok: false, code: "server_error", message: "Something went wrong. Please try again." }, 500);
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return notFound();
    return reply(cors, {
      ok: true,
      status: row.status,
      outcome: row.outcome ?? null,
      createdAt: row.created_at,
      acknowledgedAt: row.acknowledged_at ?? null,
      closedAt: row.closed_at ?? null,
      feedback: row.feedback ?? null,
      feedbackAt: row.feedback_at ?? null,
    });
  }

  // ------------------------------------------------------------------ submit
  const limited = await guardPublic(req, { endpoint: "ethics-report-submit", limit: 5, windowSeconds: HOUR, failClosed: true, headers: cors });
  if (limited) return limited;

  // Honeypot: bots fill hidden fields. Look like success, store nothing.
  if (body.website && body.website.trim() !== "") {
    return reply(cors, { ok: true, caseRef: `SU-${crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`, accessCode: generateAccessCode() });
  }

  const accessCode = generateAccessCode();
  const tokenHash = await hashAccessCode(normalizeAccessCode(accessCode) ?? "");
  const { data: caseRef, error } = await admin.rpc("ethics_submit_report", {
    p_category: body.category,
    p_description: body.description,
    p_people: body.peopleInvolved ?? null,
    p_when: body.occurredWhen ?? null,
    p_relationship: body.relationship ?? null,
    p_anonymous: body.anonymous,
    p_name: body.anonymous ? null : (body.name ?? null),
    p_contact: body.anonymous ? null : (body.contact ?? null),
    p_token_hash: tokenHash,
  });
  if (error || typeof caseRef !== "string") {
    if (error?.message?.includes("ethics_channel_not_open")) {
      return reply(cors, { ok: false, code: "channel_unavailable", message: "The online form is not available right now. Please use one of the other routes on this page." }, 503);
    }
    // Never echo error details: they could contain report text. Log the code only.
    console.error(JSON.stringify({ event: "ethics_report_submit_failed", code: error?.code ?? "unknown" }));
    return reply(cors, { ok: false, code: "server_error", message: "We couldn't record your report. Please try again, or use one of the other routes on this page." }, 500);
  }

  // Best effort: a generic "something is waiting" notice. A failure here never fails the report: the case is already stored.
  try {
    const { data: emails } = await admin.rpc("ethics_handler_emails");
    const to = (Array.isArray(emails) ? emails : []).filter((e): e is string => typeof e === "string");
    const mail = handlerNoticeEmail(caseRef);
    const results = await Promise.allSettled(to.map((addr) => sendEmail(addr, mail.subject, mail.html, mail.text)));
    const sent = results.filter((r) => r.status === "fulfilled" && r.value.ok).length;
    console.log(JSON.stringify({ event: "ethics_report_received", case_ref: caseRef, notified: sent, handlers: to.length }));
  } catch {
    console.error(JSON.stringify({ event: "ethics_report_notify_failed", case_ref: caseRef }));
  }

  return reply(cors, { ok: true, caseRef, accessCode });
});
