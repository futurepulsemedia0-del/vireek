// supabase/functions/approval-requests/index.ts
//
// Staff endpoint for dual approval of sensitive operations (see supabase/migrations/20290313000000_approval_requests.sql
// and docs/security/dual-approval.md).
//
//   POST { action: "create", approvalAction, targetType, targetId, params?, reason }  -> { ok, id }
//   POST { action: "decide", id, approve, note? }                                      -> { ok, status }
//   POST { action: "cancel", id }                                                      -> { ok, status }
//
// Security: Bearer JWT of a profiles.is_staff user (checked here with the service role, never trusted from the
// client) and, once MFA enforcement is switched on, an AAL2 session. Requester <> approver, expiry and single use are
// enforced INSIDE the database; this file only authenticates and maps errors (logic: _shared/approvals/handler.ts).
//
// Deploy:  supabase functions deploy approval-requests        (JWT verification stays ON)
// Env:     SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (set by Supabase)

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { jwtAal, mfaEnforcementActive } from "../_shared/security/aal.ts";
import { createApprovalHandler, CORS_HEADERS, type AuthResult } from "../_shared/approvals/handler.ts";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });

async function authenticate(req: Request): Promise<AuthResult> {
  if (!url || !svc) return { ok: false, status: 500, message: "Server is not configured." };
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return { ok: false, status: 401, message: "Sign in as Vireek staff." };
  try {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return { ok: false, status: 401, message: "Invalid or expired session." };
    const { data: isStaff } = await admin.rpc("is_vireek_staff", { uid: data.user.id });
    if (isStaff !== true) return { ok: false, status: 403, message: "Staff access required." };
    if (jwtAal(token) !== "aal2" && (await mfaEnforcementActive(admin))) {
      return { ok: false, status: 403, message: "MFA (AAL2) required for approvals." };
    }
    return { ok: true, userId: data.user.id };
  } catch {
    return { ok: false, status: 503, message: "Could not verify your session. Please retry." };
  }
}

const handler = createApprovalHandler({
  authenticate,
  admin,
  log: (event) => console.error(JSON.stringify(event)),
});

Deno.serve((req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  return handler(req);
});
