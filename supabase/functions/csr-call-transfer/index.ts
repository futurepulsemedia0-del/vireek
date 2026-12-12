// supabase/functions/csr-call-transfer/index.ts
//
// Live-transfers an in-progress Vapi call to a human from the CSR desk
// (/dashboard/csr-desk). Flow:
//   1. Authenticate the dashboard user (JWT) and resolve the account owner.
//   2. Load the call through the USER's RLS context — a CSR can only transfer
//      calls that belong to their own account.
//   3. Resolve the destination server-side (team member phone or the account's
//      forwarding number). The client only sends an id, never a raw number, so
//      this endpoint can't be used to dial arbitrary numbers.
//   4. Look up the call's control URL at Vapi and issue a `transfer` command.
//   5. Record the escalation on the call row and in csr_call_actions (audit).
//
// Required secrets (already used elsewhere in this project):
//   VAPI_PRIVATE_KEY            Vapi private API key
//   SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY   (auto-provided)
//
// Deploy:  supabase functions deploy csr-call-transfer

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { withCors } from "../_shared/http/cors.ts";
import { requireSignedInUser } from "../_shared/http/userAuth.ts";
import { parseBody } from "../_shared/http/zodRequest.ts";
import { HttpError, errorResponse, newRequestId } from "../_shared/http/core.ts";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { asFraudDb, blockedBody, gateDestinationOnly } from "../_shared/fraud/outboundGate.ts";
import {
  TRANSFER_CALL_LIMIT,
  TRANSFER_PERMISSION,
  TRANSFER_USER_LIMIT,
  VAPI_TIMEOUT_MS,
  claimedByOther,
  isAllowedControlUrl,
  publicTransferError,
  toE164,
  transferBodySchema,
} from "../_shared/csr-desk/transferLogic.ts";

const VAPI_CALL_URL = "https://api.vapi.ai/call";
const NO_STORE = { "Content-Type": "application/json", "Cache-Control": "no-store" };

function json(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...NO_STORE, ...extra } });
}

Deno.serve(withCors(async (req: Request) => {
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);
  const requestId = newRequestId(req);

  const auth = await requireSignedInUser(req, { fn: "csr-call-transfer" });
  if (!auth.ok) return auth.response;
  const actorId = auth.userId;

  let body;
  try {
    body = await parseBody(req, transferBodySchema, { maxBytes: 2_000 });
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e, requestId);
    return json({ success: false, error: "Invalid request" }, 400);
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth.authHeader } },
    auth: { persistSession: false },
  });
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  // Same permission the desk page requires; evaluated as the caller; fails closed.
  const { data: allowed, error: permErr } = await userClient.rpc("has_account_permission", { p_key: TRANSFER_PERMISSION });
  if (permErr) return json({ success: false, error: "Could not verify your permissions." }, 500);
  if (allowed !== true) return json({ success: false, error: "You don't have permission to transfer calls." }, 403);

  // Abuse limits. A limiter outage must not close the hand-off lane (plan registry: "hand-off lane must stay open"),
  // so a limiter ERROR lets the request through; a limiter DENY does not.
  const limiter = dbRateLimiter({ rpc: (fn, args) => admin.rpc(fn, args) });
  try {
    const perUser = await limiter.hit(`csr-transfer:u:${actorId}`, TRANSFER_USER_LIMIT.limit, TRANSFER_USER_LIMIT.windowSeconds);
    if (!perUser.allowed) return json({ success: false, error: "Too many transfers. Wait a moment." }, 429, { "Retry-After": String(perUser.retryAfter) });
    const perCall = await limiter.hit(`csr-transfer:c:${body.call_id}`, TRANSFER_CALL_LIMIT.limit, TRANSFER_CALL_LIMIT.windowSeconds);
    if (!perCall.allowed) return json({ success: false, error: "A transfer for this call was just requested." }, 409, { "Retry-After": String(perCall.retryAfter) });
  } catch {
    console.error(JSON.stringify({ event: "csr_transfer_limiter_unavailable", request_id: requestId }));
  }

  // RLS-scoped read: returns nothing for another account's call.
  const { data: call, error: callErr } = await userClient
    .from("calls")
    .select("id, user_id, vapi_call_id, duration_seconds")
    .eq("id", body.call_id)
    .maybeSingle();
  if (callErr || !call) return json({ success: false, error: "Call not found" }, 404);
  if (call.duration_seconds != null) return json({ success: false, error: "This call has already ended" }, 409);
  if (!call.vapi_call_id) return json({ success: false, error: "Call is not connected to the voice provider" }, 409);
  const ownerId = call.user_id as string;

  // Another CSR is working this call right now.
  const { data: claim } = await userClient
    .from("csr_call_claims")
    .select("claimed_by, expires_at")
    .eq("call_id", call.id)
    .maybeSingle();
  if (claimedByOther(claim as { claimed_by: string; expires_at: string } | null, actorId, Date.now())) {
    return json({ success: false, error: "A colleague is handling this call." }, 409);
  }

  // Destination is resolved server-side; the client only sends an id.
  let destination: string | null = null;
  let destinationLabel = "Main line";
  if (body.target.type === "team_member") {
    const { data: member } = await admin
      .from("team_members")
      .select("member_name, member_phone")
      .eq("id", body.target.id)
      .eq("account_owner_id", ownerId)
      .eq("invite_status", "active")
      .maybeSingle();
    destination = toE164(member?.member_phone);
    destinationLabel = member?.member_name || "Team member";
  } else {
    const { data: owner } = await admin.from("profiles").select("forwarding_number").eq("id", ownerId).maybeSingle();
    destination = toE164(owner?.forwarding_number);
  }
  if (!destination) return json({ success: false, error: "No valid phone number is configured for that destination" }, 422);

  // Destination policy (premium / unroutable / international-locked). The numbers are tenant-editable.
  const gate = await gateDestinationOnly(asFraudDb(admin), ownerId, destination, "csr-call-transfer");
  if (!gate.allowed) return json(blockedBody(gate.blocked), gate.blocked.httpStatus);

  const vapiKey = Deno.env.get("VAPI_PRIVATE_KEY");
  if (!vapiKey) return json({ success: false, error: "Voice provider is not configured" }, 500);

  const audit = async (status: "success" | "failed", detail: Record<string, unknown>) => {
    const { error } = await admin.from("csr_call_actions").insert({
      user_id: ownerId,
      actor_id: actorId,
      call_id: call.id,
      action: "transfer",
      status,
      detail: { destination_label: destinationLabel, ...detail },
    });
    if (error) console.error(JSON.stringify({ event: "csr_transfer_audit_failed", request_id: requestId }));
  };

  try {
    const callRes = await fetch(`${VAPI_CALL_URL}/${encodeURIComponent(call.vapi_call_id)}`, {
      headers: { Authorization: `Bearer ${vapiKey}` },
      signal: AbortSignal.timeout(VAPI_TIMEOUT_MS),
    });
    if (!callRes.ok) throw new Error(`Vapi call lookup failed (${callRes.status})`);
    const controlUrl = (await callRes.json())?.monitor?.controlUrl;
    if (!isAllowedControlUrl(controlUrl)) throw new Error("This call cannot be controlled (no usable control URL)");

    const ctrlRes = await fetch(controlUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "transfer",
        destination: { type: "number", number: destination },
        content: "One moment, I'm connecting you with a member of our team.",
      }),
      signal: AbortSignal.timeout(VAPI_TIMEOUT_MS),
    });
    if (!ctrlRes.ok) throw new Error(`Vapi transfer failed (${ctrlRes.status})`);

    const { error: updErr } = await admin
      .from("calls")
      .update({ escalated_to: destinationLabel, escalated_at: new Date().toISOString() })
      .eq("id", call.id);
    if (updErr) console.error(JSON.stringify({ event: "csr_transfer_call_update_failed", request_id: requestId }));
    await audit("success", {});
    return json({ success: true, destination_label: destinationLabel });
  } catch (err) {
    await audit("failed", { error: (err instanceof Error ? err.message : "Transfer failed").slice(0, 200) });
    console.error(JSON.stringify({ event: "csr_transfer_failed", request_id: requestId }));
    return json({ success: false, error: publicTransferError() }, 502);
  }
}));
