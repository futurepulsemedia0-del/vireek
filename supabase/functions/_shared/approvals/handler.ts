// supabase/functions/_shared/approvals/handler.ts
//
// Request handling for the staff endpoint `approval-requests`:
//   POST { action: "create", approvalAction, targetType, targetId, params?, reason }  -> 200 { id }
//   POST { action: "decide", id, approve: boolean, note? }                            -> 200 { status }
//   POST { action: "cancel", id }                                                     -> 200 { status }
//
// Authentication (JWT -> staff + MFA) is injected, so this file has no Deno / npm imports and is unit-tested.
// All rules (requester <> approver, expiry, single use) live in the database; this layer only validates input,
// maps database errors to stable HTTP answers, and records refused self-approvals (a raise rolls its own log back).

import { assertSafeParams, isApprovalAction, type RpcClient } from "./requireApproval.ts";

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*", // bearer-JWT endpoint; no cookies involved
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, apikey, X-Client-Info",
};

export type AuthResult = { ok: true; userId: string } | { ok: false; status: number; message: string };

export interface ApprovalHandlerDeps {
  /** Verifies the JWT, that the user is staff, and (when enforced) an AAL2 session. Must never throw. */
  authenticate(req: Request): Promise<AuthResult>;
  admin: RpcClient;
  log?(event: Record<string, unknown>): void;
}

const MAX_BODY_BYTES = 8 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TARGET_TYPE_RE = /^[a-z][a-z0-9_]{1,39}$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
const fail = (status: number, code: string, message: string) => json({ ok: false, code, message }, status);

interface DbError { message: string; code?: string }

/** Database messages are written for staff, but only whitelisted ones are echoed; everything else is generic. */
function mapDbError(err: DbError, log?: ApprovalHandlerDeps["log"]): Response {
  const m = err.message ?? "";
  if (err.code === "42501") {
    if (m.includes("self_approval_forbidden")) return fail(403, "self_approval_forbidden", "You cannot approve or reject your own request.");
    if (m.includes("only the requester")) return fail(403, "requester_only", "Only the person who asked can cancel this request.");
    if (m.includes("staff_only")) return fail(403, "staff_only", "Staff access required.");
    return fail(403, "forbidden", "Not allowed.");
  }
  if (err.code === "P0002") return fail(404, "not_found", "Request not found.");
  if (err.code === "P0001") return fail(409, "conflict", "This request can no longer be changed (it was already decided, cancelled, used or expired).");
  if (err.code === "22023") return fail(422, "invalid", "The request is not valid. A reason of 15 to 500 characters is required.");
  log?.({ event: "approval_requests_db_error", code: err.code ?? null });
  return fail(500, "server_error", "Something went wrong. Please try again.");
}

export function createApprovalHandler(deps: ApprovalHandlerDeps): (req: Request) => Promise<Response> {
  return async function handle(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    if (req.method !== "POST") return fail(405, "method_not_allowed", "POST only.");

    const auth = await deps.authenticate(req);
    if (!auth.ok) return fail(auth.status, "unauthorized", auth.message);

    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return fail(413, "too_large", "Request is too large.");
    let body: Record<string, unknown>;
    try {
      const parsed = JSON.parse(raw);
      if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      body = parsed as Record<string, unknown>;
    } catch {
      return fail(400, "invalid_json", "Invalid JSON body.");
    }

    if (body.action === "create") {
      if (!isApprovalAction(body.approvalAction)) return fail(422, "invalid", "Unknown approvalAction.");
      if (typeof body.targetType !== "string" || !TARGET_TYPE_RE.test(body.targetType)) return fail(422, "invalid", "targetType must be lowercase letters, digits and underscores.");
      if (typeof body.targetId !== "string" || body.targetId.length < 1 || body.targetId.length > 120) return fail(422, "invalid", "targetId must be 1 to 120 characters.");
      if (typeof body.reason !== "string") return fail(422, "invalid", "A reason is required.");
      const params = body.params ?? {};
      try {
        assertSafeParams(params);
      } catch (e) {
        return fail(422, "invalid_params", e instanceof Error ? e.message : "Invalid params.");
      }
      const { data, error } = await deps.admin.rpc("approval_request_create", {
        p_actor: auth.userId,
        p_action: body.approvalAction,
        p_target_type: body.targetType,
        p_target_id: body.targetId,
        p_params: params,
        p_reason: body.reason,
      });
      if (error) return mapDbError(error, deps.log);
      if (typeof data !== "string" || !UUID_RE.test(data)) return fail(500, "server_error", "Something went wrong. Please try again.");
      return json({ ok: true, id: data });
    }

    if (body.action === "decide") {
      if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return fail(422, "invalid", "id must be a UUID.");
      if (typeof body.approve !== "boolean") return fail(422, "invalid", "approve must be true or false.");
      if (body.note !== undefined && body.note !== null && (typeof body.note !== "string" || body.note.length > 500)) return fail(422, "invalid", "note must be at most 500 characters.");
      const { data, error } = await deps.admin.rpc("approval_request_decide", {
        p_actor: auth.userId,
        p_id: body.id,
        p_approve: body.approve,
        p_note: typeof body.note === "string" ? body.note : null,
      });
      if (error) {
        if (error.code === "42501" && error.message.includes("self_approval_forbidden")) {
          try {
            await deps.admin.rpc("approval_record_denial", { p_actor: auth.userId, p_request: body.id, p_action: null, p_code: "self_approval_forbidden" });
          } catch { /* best effort */ }
        }
        return mapDbError(error, deps.log);
      }
      if (data === "expired") return fail(410, "expired", "This request expired before it was decided.");
      if (data !== "approved" && data !== "rejected") return fail(500, "server_error", "Something went wrong. Please try again.");
      return json({ ok: true, status: data });
    }

    if (body.action === "cancel") {
      if (typeof body.id !== "string" || !UUID_RE.test(body.id)) return fail(422, "invalid", "id must be a UUID.");
      const { data, error } = await deps.admin.rpc("approval_request_cancel", { p_actor: auth.userId, p_id: body.id });
      if (error) return mapDbError(error, deps.log);
      return json({ ok: true, status: data === "cancelled" ? "cancelled" : "unknown" });
    }

    return fail(400, "unknown_action", "Unknown action. Use create, decide or cancel.");
  };
}
