// supabase/functions/call-inspector/index.ts
//
// Staff-only companion to the inspector RPCs. Two actions the database cannot do alone:
//   transcript - REDACTED transcript (tenant-sealed transcripts are never opened)
//   replay     - sandbox replay of the stored numeric timeline against current detector thresholds
// Access control, in order: (1) the caller JWT must resolve to a real, non-anonymous user (auth.getUser), (2) a reason of
// >=10 chars, (3) inspector_log_access (DB) checks profiles.is_staff, step-up/AAL2, kill switch and per-staff rate limits and writes
// the audit row (plus the tenant-visible access trail for transcripts) BEFORE any data is read; if it fails, nothing is returned.
// Optional secrets: none required. VAPI_REPLAY_SANDBOX_URL / _SECRET are NOT used: replay is in-process only.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { scrubString } from "../_shared/observability/redact.ts";
import { replayTimeline } from "../_shared/observability/replay.ts";
import type { CallTimeline } from "../_shared/observability/callTimeline.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const auth = req.headers.get("Authorization") ?? "";
  if (!url || !anon || !service) return json({ error: "Server not configured" }, 500);
    const bearer = /^Bearer\s+(\S+)$/.exec(auth.trim());
  if (!bearer) return json({ error: "Unauthorized" }, 401);

  // Caller-scoped client: auth.uid() inside the RPCs is the real staff member.
  const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { autoRefreshToken: false, persistSession: false } });
  // gateway-jwt-only rule: the public anon key and anonymous sessions are valid JWTs, so resolve a real user BEFORE reading the body.
  // Staff status, step-up, rate limits and the audit row are then enforced by inspector_log_access in the database.
  const who = await asUser.auth.getUser(bearer[1]);
  if (who.error || !who.data?.user || who.data.user.is_anonymous) return json({ error: "Unauthorized" }, 401);

  let body: { action?: string; vapiCallId?: string; reason?: string };
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
    body = JSON.parse(raw);
    if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid JSON" }, 400);
  } catch { return json({ error: "Invalid JSON" }, 400); }
  const vapiCallId = typeof body.vapiCallId === "string" ? body.vapiCallId.trim().slice(0, 128) : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!vapiCallId || (body.action !== "transcript" && body.action !== "replay")) return json({ error: "Invalid request" }, 400);
  if (reason.length < 10) return json({ error: "A reason of at least 10 characters is required" }, 400);

  const audit = await asUser.rpc("inspector_log_access", { p_action: body.action, p_vapi_call_id: vapiCallId, p_reason: reason, p_target_user_id: null });
    if (audit.error) {
    const msg = String(audit.error.message ?? "");
    if (audit.error.code === "SR429") return json({ error: "Rate limited" }, 429);
    if (msg.includes("inspector_disabled")) return json({ error: "Inspector is disabled" }, 503);
    if (msg.includes("step_up_required")) return json({ error: "Step-up required" }, 403);
    if (audit.error.code === "42501") return json({ error: "Forbidden" }, 403);
    return json({ error: "Audit failed" }, 500);
  } ? "Forbidden" : "Audit failed" }, audit.error.code === "42501" ? 403 : 500);

  const admin = createClient(url, service, { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    if (body.action === "replay") {
      const { data } = await admin.from("call_traces").select("timeline, flags").eq("vapi_call_id", vapiCallId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      const t = data?.timeline as CallTimeline | undefined;
      if (!t || !t.summary) return json({ error: "No stored timeline for this call (expired or never recorded)" }, 404);
      return json({ replay: replayTimeline(t, (data?.flags ?? []) as string[]) });
    }

    const { data: call } = await admin.from("calls").select("transcript").eq("vapi_call_id", vapiCallId).maybeSingle();
    const raw = typeof call?.transcript === "string" ? call.transcript : null;
    if (!raw) return json({ error: "No transcript stored for this call" }, 404);
    if (raw.startsWith("sealed://")) return json({ sealed: true, lines: [], note: "This tenant seals transcripts with its own key. Inspectors cannot read them." });
    const lines = raw.split(/\r?\n/).slice(0, 400).map((l) => scrubString(l, 400));
    return json({ sealed: false, lines, note: "Phone numbers, e-mails, card/SSN-like numbers and signed URLs are masked. Names and free-text addresses may remain: treat as confidential." });
  } catch {
    return json({ error: "Inspector failed" }, 500);
  }
});
