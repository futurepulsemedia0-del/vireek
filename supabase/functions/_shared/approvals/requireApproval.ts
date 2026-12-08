// supabase/functions/_shared/approvals/requireApproval.ts
//
// requireApproval(): the ONE call a sensitive staff operation makes before it does anything irreversible.
//
//   const gate = await requireApproval(deps, {
//     action: "impersonation_grant", actorId: staffId, targetType: "account", targetId: accountId,
//     params: { minutes: 30 },            // identifiers and options only; NEVER secrets (see assertSafeParams)
//   });
//   if (!gate.ok) return approvalDeniedResponse(gate);   // 403 / 409 / 503 with a stable `code`
//
// What it does (all decisions are made in the database, see 20290313000000_approval_requests.sql):
//   1. approval_enforced(action)  -> if the switch is OFF the call is a no-op (default today: nothing changes).
//   2. approval_consume(...)      -> atomically spends ONE approved, unexpired request that
//                                    - was made by this same actor,
//                                    - was approved by somebody else (requester <> approver),
//                                    - matches action + target + sha256(params) exactly.
//   3. Anything unexpected (RPC error, bad shape) FAILS CLOSED: the operation is refused with 503.
//
// No Deno / npm imports: everything I/O is injected so the whole decision is unit-testable.

export const APPROVAL_ACTIONS = [
  "data_export",
  "account_erasure",
  "plan_override",
  "provider_key_change",
  "impersonation_grant",
] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];

export const APPROVAL_DENIAL_CODES = [
  "approval_required", // no request exists for exactly this operation
  "approval_pending", // asked for, nobody has decided yet
  "approval_rejected",
  "approval_expired",
  "approval_used", // the single-use approval was already spent
  "approval_unavailable", // we could not check: fail closed
  "approval_invalid", // the caller passed bad input (a programming error)
] as const;
export type ApprovalDenialCode = (typeof APPROVAL_DENIAL_CODES)[number];

export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
}

export interface ApprovalInput {
  action: ApprovalAction;
  /** The staff member who is about to run the operation (= the original requester). */
  actorId: string;
  targetType: string;
  targetId: string;
  /** Exactly the options of the operation. Changing any value requires a new approval. */
  params?: Record<string, unknown>;
}

export type ApprovalResult =
  | { ok: true; enforced: false; approvalId: null }
  | { ok: true; enforced: true; approvalId: string }
  | { ok: false; code: ApprovalDenialCode; status: number; action: ApprovalAction; message: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TARGET_TYPE_RE = /^[a-z][a-z0-9_]{1,39}$/;
const MAX_PARAMS_BYTES = 4096;

/** Keys that must never be stored in an approval request (it is readable by all staff and kept forever). */
const SECRET_KEY_RE = /(secret|token|password|passwd|api[_-]?key|private[_-]?key|authorization|credential|bearer|otp|pin)s?$/i;

export const DENIAL_STATUS: Record<ApprovalDenialCode, number> = {
  approval_required: 403,
  approval_pending: 403,
  approval_rejected: 403,
  approval_expired: 403,
  approval_used: 409,
  approval_unavailable: 503,
  approval_invalid: 400,
};

export const DENIAL_MESSAGE: Record<ApprovalDenialCode, string> = {
  approval_required: "A second staff member must approve this operation first.",
  approval_pending: "This operation is waiting for a second staff member to approve it.",
  approval_rejected: "A second staff member rejected this operation.",
  approval_expired: "The approval has expired. Ask for a new one.",
  approval_used: "This approval was already used. Ask for a new one.",
  approval_unavailable: "Approval could not be checked right now, so the operation was not run.",
  approval_invalid: "The approval check was called with invalid input.",
};

/** Throws a plain Error naming the first unsafe key/value. Used for params and by the request endpoint. */
export function assertSafeParams(params: unknown): asserts params is Record<string, unknown> {
  if (params === null || typeof params !== "object" || Array.isArray(params)) {
    throw new Error("params must be an object");
  }
  const walk = (value: unknown, path: string, depth: number): void => {
    if (depth > 4) throw new Error(`params too deeply nested at ${path}`);
    if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return;
    if (Array.isArray(value)) {
      if (value.length > 50) throw new Error(`params array too long at ${path}`);
      value.forEach((v, i) => walk(v, `${path}[${i}]`, depth + 1));
      return;
    }
    if (typeof value === "object") {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (SECRET_KEY_RE.test(k)) throw new Error(`params must not contain secrets (key "${k}")`);
        walk(v, `${path}.${k}`, depth + 1);
      }
      return;
    }
    throw new Error(`params has an unsupported value at ${path}`);
  };
  walk(params, "params", 0);
  if (new TextEncoder().encode(JSON.stringify(params)).length > MAX_PARAMS_BYTES) {
    throw new Error("params are too large");
  }
}

export function isApprovalAction(v: unknown): v is ApprovalAction {
  return typeof v === "string" && (APPROVAL_ACTIONS as readonly string[]).includes(v);
}

function deny(action: ApprovalAction, code: ApprovalDenialCode): ApprovalResult {
  return { ok: false, code, status: DENIAL_STATUS[code], action, message: DENIAL_MESSAGE[code] };
}

function isDenialCode(v: unknown): v is ApprovalDenialCode {
  return typeof v === "string" && (APPROVAL_DENIAL_CODES as readonly string[]).includes(v);
}

export async function requireApproval(deps: { admin: RpcClient; log?: (event: Record<string, unknown>) => void }, input: ApprovalInput): Promise<ApprovalResult> {
  const { action, actorId, targetType, targetId } = input;
  const params = input.params ?? {};

  const invalid = (): ApprovalResult => deny(action, "approval_invalid");
  if (!isApprovalAction(action)) return invalid();
  if (!UUID_RE.test(actorId) || !TARGET_TYPE_RE.test(targetType) || typeof targetId !== "string" || targetId.length < 1 || targetId.length > 120) {
    return invalid();
  }
  try {
    assertSafeParams(params);
  } catch {
    return invalid();
  }

  // 1. Is this action gated at all?
  let enforced: boolean;
  try {
    const { data, error } = await deps.admin.rpc("approval_enforced", { p_action: action });
    if (error || typeof data !== "boolean") {
      deps.log?.({ event: "approval_check_failed", action, step: "enforced", reason: error ? "rpc_error" : "bad_shape" });
      return deny(action, "approval_unavailable");
    }
    enforced = data;
  } catch {
    deps.log?.({ event: "approval_check_failed", action, step: "enforced", reason: "exception" });
    return deny(action, "approval_unavailable");
  }
  if (!enforced) return { ok: true, enforced: false, approvalId: null };

  // 2. Spend one matching approval.
  let consumed: { ok?: unknown; id?: unknown; code?: unknown };
  try {
    const { data, error } = await deps.admin.rpc("approval_consume", {
      p_actor: actorId,
      p_action: action,
      p_target_type: targetType,
      p_target_id: targetId,
      p_params: params,
    });
    if (error || data === null || typeof data !== "object") {
      deps.log?.({ event: "approval_check_failed", action, step: "consume", reason: error ? "rpc_error" : "bad_shape" });
      return deny(action, "approval_unavailable");
    }
    consumed = data as typeof consumed;
  } catch {
    deps.log?.({ event: "approval_check_failed", action, step: "consume", reason: "exception" });
    return deny(action, "approval_unavailable");
  }

  if (consumed.ok === true && typeof consumed.id === "string" && UUID_RE.test(consumed.id)) {
    return { ok: true, enforced: true, approvalId: consumed.id };
  }

  const code: ApprovalDenialCode = isDenialCode(consumed.code) ? consumed.code : "approval_required";
  // The refusal itself must be on the record (the database cannot log it: a raise would roll the log back).
  try {
    await deps.admin.rpc("approval_record_denial", { p_actor: actorId, p_request: null, p_action: action, p_code: code });
  } catch {
    /* best effort: the refusal still stands */
  }
  return deny(action, code);
}

/** Body for the HTTP answer. The caller wraps it in its own json() helper / CORS headers. */
export function approvalDeniedBody(result: Extract<ApprovalResult, { ok: false }>): { error: string; code: ApprovalDenialCode; action: ApprovalAction; message: string } {
  return { error: result.message, code: result.code, action: result.action, message: result.message };
}
