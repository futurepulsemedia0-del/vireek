// supabase/functions/rescission/index.ts
//
// Right-to-cancel workflow endpoint. The rules engine decides IF and UNTIL WHEN; this function only persists
// that verdict (contract_rescission_windows) and runs the customer cancellation link.
// NOT LEGAL ADVICE. Notice wording is data supplied by counsel, never generated here.
//
// POST JSON, staff actions (Authorization: Bearer <user JWT>, office roles only):
//   { action: "open", customerId?, jobId?, documentId?, saleLocation, signedAt?, totalCents?, isEmergencyRepair?,
//     emergencyWaiverSigned?, counterpartyState?, address? }       -> { applies, windowId?, deadlineDate?, ... }
//   { action: "issue_link", windowId }                             -> { token, expiresAt }   (token shown ONCE)
// POST JSON, public actions (no JWT; possession of the single-purpose token is the credential):
//   { action: "public_view", token }                               -> { valid, businessName?, deadlineDate?, ... }
//   { action: "public_cancel", token }                             -> { result }
// Deploy: supabase functions deploy rescission --no-verify-jwt   (auth is enforced in-code)

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { evaluateForAccount } from "../_shared/compliance-rules/load.ts";
import { isValidTimezone } from "../_shared/messaging/quietHoursCore.ts";
import type { RuleVersion, SaleLocation } from "../_shared/compliance-rules/types.ts";
import { isWellFormedToken, newToken, pickGoverningRescission, sha256Hex } from "../_shared/rescission/windowLogic.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey, x-client-info",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LOCATIONS: readonly SaleLocation[] = ["customer_home", "business_premises", "phone", "online", "other"];
const DEFAULT_TZ = "America/New_York"; // same fallback as the rules engine, so both sides agree on the signing day
const LINK_GRACE_DAYS = 90; // the link keeps working after the window closes so a late request is still RECORDED
const clip = (v: unknown, n: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);
const uuidOrNull = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v : null);

function dbError(e: { message?: string } | null): { code: string; status: number } {
  const m = /RESCISSION_[A-Z_]+/.exec(e?.message ?? "");
  const code = m ? m[0] : "RESCISSION_FAILED";
  const status = code.endsWith("FORBIDDEN") ? 403 : code.endsWith("NOT_FOUND") ? 404 : code === "RESCISSION_FAILED" ? 500 : 400;
  return { code, status };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, unknown>;
  try { body = (await req.json()) as Record<string, unknown>; } catch { return json({ error: "Invalid JSON body." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid JSON body." }, 400);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });

  try {
    // ---------------------------------------------------------------- public (token) actions
    if (body.action === "public_view" || body.action === "public_cancel") {
      if (!isWellFormedToken(body.token)) return json({ error: "invalid_link" }, 404);
      const hash = await sha256Hex(body.token);
      if (body.action === "public_view") {
        const { data, error } = await admin.rpc("rescission_public_view", { p_token_hash: hash });
        if (error) return json({ error: "unavailable" }, 500);
        return json(data);
      }
      const { data, error } = await admin.rpc("rescission_cancel_by_token", { p_token_hash: hash });
      if (error) return json({ error: "unavailable" }, 500);
      const res = data as { result: string; user_id?: string; job_id?: string | null };
      if ((res.result === "cancelled" || res.result === "late_recorded") && res.user_id) {
        // Tell the owner. Failure here must never undo or hide the customer's cancellation.
        try {
          await admin.from("notifications").insert({
            user_id: res.user_id, type: "rescission_cancellation",
            title: res.result === "cancelled" ? "A customer cancelled within the right-to-cancel window" : "Cancellation received after the window closed",
            message: res.result === "cancelled"
              ? "A customer used the cancellation link. Stop or reverse any work and review refunds with your advisor."
              : "A cancellation request arrived after the window closed. It was recorded, not discarded. Review it with your advisor before responding.",
            action_url: "/dashboard/right-to-cancel",
          });
        } catch (e) {
          console.error(JSON.stringify({ event: "rescission_notify_failed", error: String(e) }));
        }
      }
      // The public page learns the outcome only, never internal ids.
      return json({ result: res.result });
    }

    // ---------------------------------------------------------------- staff actions
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return json({ error: "Missing Authorization header." }, 401);
    const { data: u, error: uErr } = await admin.auth.getUser(jwt);
    if (uErr || !u?.user) return json({ error: "Invalid or expired session." }, 401);
    const asUser = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
      auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: ownerId, error: oErr } = await asUser.rpc("get_account_owner_id");
    if (oErr || !ownerId) return json({ error: "No account found for this user." }, 403);
    const { data: canManage } = await asUser.rpc("rescission_can_manage");
    if (canManage !== true) return json({ error: "RESCISSION_FORBIDDEN" }, 403);
    const owner = ownerId as string;

    if (body.action === "issue_link") {
      const windowId = uuidOrNull(body.windowId);
      if (!windowId) return json({ error: "windowId must be a UUID." }, 400);
      const { data: w } = await admin.from("contract_rescission_windows").select("id, closes_at, user_id").eq("id", windowId).eq("user_id", owner).maybeSingle();
      if (!w) return json({ error: "RESCISSION_WINDOW_NOT_FOUND" }, 404);
      const token = newToken();
      const expiresAt = new Date(Math.max(Date.parse(w.closes_at as string), Date.now()) + LINK_GRACE_DAYS * 86_400_000).toISOString();
      const { error } = await admin.rpc("rescission_issue_token", { p_user: owner, p_window: windowId, p_token_hash: await sha256Hex(token), p_expires_at: expiresAt });
      if (error) { const d = dbError(error); return json({ error: d.code }, d.status); }
      return json({ token, expiresAt });
    }

    if (body.action === "open") {
      const customerId = uuidOrNull(body.customerId);
      const jobId = uuidOrNull(body.jobId);
      const documentId = uuidOrNull(body.documentId);
      if (!customerId && !jobId && !documentId) return json({ error: "Provide customerId, jobId or documentId." }, 400);
      if (!LOCATIONS.includes(body.saleLocation as SaleLocation)) return json({ error: `saleLocation must be one of ${LOCATIONS.join(", ")}.` }, 400);
      const signedAt = body.signedAt === undefined ? new Date() : new Date(String(body.signedAt));
      if (Number.isNaN(signedAt.getTime()) || signedAt.getTime() > Date.now() + 5 * 60_000) return json({ error: "signedAt must be a valid, non-future timestamp." }, 400);
      const total = body.totalCents === undefined ? undefined : Number(body.totalCents);
      if (total !== undefined && (!Number.isInteger(total) || total < 0)) return json({ error: "totalCents must be a non-negative integer." }, 400);

      const result = await evaluateForAccount(admin, owner, {
        surface: "contract", customerId, counterpartyState: clip(body.counterpartyState, 5), address: clip(body.address, 300),
        document: {
          saleLocation: body.saleLocation as SaleLocation, totalCents: total, signedAt: signedAt.toISOString(),
          isEmergencyRepair: body.isEmergencyRepair === true, emergencyWaiverSigned: body.emergencyWaiverSigned === true,
        },
        subjectType: "contract", subjectId: documentId ?? jobId ?? customerId ?? undefined, source: "rescission", now: signedAt,
      });
      if (!result.rescissionDeadline) return json({ applies: false, assumptions: result.assumptions });

      const governing = pickGoverningRescission(result.findings, result.rescissionDeadline);
      if (!governing) {
        // Fail closed: never store a deadline whose governing rule we cannot name.
        console.error(JSON.stringify({ event: "rescission_no_governing_rule", deadline: result.rescissionDeadline }));
        return json({ error: "RESCISSION_RULE_UNRESOLVED" }, 500);
      }
      const { data: catalog } = await admin.rpc("compliance_catalog");
      const version = ((catalog ?? []) as RuleVersion[]).find((v) => v.id === governing.versionId);
      const days = Number(version?.params?.days);
      if (!version || !Number.isInteger(days)) return json({ error: "RESCISSION_RULE_UNRESOLVED" }, 500);

      const [{ data: cust }, { data: bp }] = await Promise.all([
        customerId ? admin.from("customers").select("timezone").eq("id", customerId).eq("user_id", owner).maybeSingle() : Promise.resolve({ data: null }),
        admin.from("business_profile").select("timezone").eq("user_id", owner).maybeSingle(),
      ]);
      const tz = [cust?.timezone, bp?.timezone].find((t) => isValidTimezone(t as string | null)) as string | undefined ?? DEFAULT_TZ;

      const key = documentId ? `doc:${documentId}` : jobId ? `job:${jobId}` : `cust:${customerId}:${signedAt.toISOString().slice(0, 10)}`;
      const { data, error } = await admin.rpc("rescission_open_window", {
        p_user: owner, p_customer: customerId, p_job: jobId, p_document: documentId, p_jurisdiction: governing.jurisdiction,
        p_rule_version: governing.versionId, p_sale_location: body.saleLocation, p_signed_at: signedAt.toISOString(), p_timezone: tz,
        p_days: days, p_deadline: result.rescissionDeadline, p_work_hold: version.params.holdWork === true,
        p_waiver: false, p_idempotency_key: key,
      });
      if (error) { const d = dbError(error); return json({ error: d.code }, d.status); }
      return json({
        applies: true, ...(data as Record<string, unknown>), deadlineDate: result.rescissionDeadline, jurisdiction: governing.jurisdiction,
        actions: result.actions, assumptions: result.assumptions,
      });
    }

    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error(JSON.stringify({ event: "rescission_failed", error: String(e) }));
    return json({ error: "Internal error." }, 500);
  }
});
