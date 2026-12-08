// supabase/functions/phone-integrations-admin/index.ts
//
// JWT-authenticated control plane for the business-phone forwarding / SIP handoff settings.
//   actions: list | save | remove      (account owner, or team member with can_edit_business_profile)
// The account is ALWAYS derived from the session (owner id or team_members row), never from the request body.
// Writes use the service role AFTER the caller is identified and authorised. Input is re-validated server-side with the
// same pure rules the UI uses. Vendor adapters are stubs (NOT live-verified): this function never calls a vendor API.
// Deploy: supabase functions deploy phone-integrations-admin

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { canEditPhoneIntegrations } from "../_shared/phone-integrations/access.ts";
import { normalizeE164, parseSipUri, RING_SECONDS_DEFAULT, validateHandoffConfig } from "../_shared/phone-integrations/forwarding.ts";
import { getAdapter, isPhoneVendor } from "../_shared/phone-integrations/registry.ts";
import type { HandoffMode } from "../_shared/phone-integrations/types.ts";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey" };
const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const COLS = "vendor, handoff_mode, forward_to_number, sip_uri, ring_seconds, status, notes, updated_at";
const MAX_BODY_BYTES = 8 * 1024;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL"), svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !svc) return json({ error: "Server not configured" }, 500);
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Unauthorized" }, 401);
  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: u, error: uErr } = await admin.auth.getUser(token);
  if (uErr || !u?.user) return json({ error: "Unauthorized" }, 401);
  const user = u.user;

  // ---- resolve account owner + permission (same model as the reputation function) ----
  const { data: profile } = await admin.from("profiles").select("id, role, email").eq("id", user.id).maybeSingle();
  let ownerId: string | null = profile?.role === "owner" ? user.id : null;
  let teamPermissions: Record<string, unknown> | null = null;
  let customRolePermissions: Record<string, unknown> | null = null;
  if (!ownerId) {
    const { data: tm } = await admin
      .from("team_members")
      .select("account_owner_id, permissions, custom_role:custom_roles(permissions)")
      .eq("member_email", profile?.email ?? user.email ?? "")
      .maybeSingle();
    if (tm?.account_owner_id) {
      ownerId = tm.account_owner_id as string;
      teamPermissions = (tm.permissions as Record<string, unknown> | null) ?? null;
      customRolePermissions = ((tm.custom_role as { permissions?: Record<string, unknown> } | null)?.permissions) ?? null;
    }
  }
  if (!ownerId) return json({ error: "No account" }, 403);
  if (!canEditPhoneIntegrations({ role: profile?.role, teamPermissions, customRolePermissions })) return json({ error: "Forbidden" }, 403);
  const owner: string = ownerId;

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return json({ error: "Payload too large" }, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw) as Record<string, unknown>; } catch { return json({ error: "Invalid JSON" }, 400); }
  if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid JSON" }, 400);
  const action = String(body.action ?? "");

  switch (action) {
    case "list": {
      const { data, error } = await admin.from("business_phone_integrations").select(COLS).eq("user_id", owner).order("vendor", { ascending: true });
      if (error) return json({ error: "Could not load settings" }, 500);
      return json({ integrations: data ?? [] });
    }

    case "save": {
      if (!isPhoneVendor(body.vendor)) return json({ error: "vendor" }, 400);
      const mode = body.handoff_mode;
      if (mode !== "forward_number" && mode !== "sip_uri") return json({ error: "handoff_mode" }, 400);
      const status = body.status === undefined ? "draft" : body.status;
      if (status !== "draft" && status !== "configured" && status !== "disabled") return json({ error: "status" }, 400);

      const ringRaw = body.ring_seconds === undefined || body.ring_seconds === null ? RING_SECONDS_DEFAULT : body.ring_seconds;
      const ring = typeof ringRaw === "number" ? ringRaw : Number.NaN;
      const forward = typeof body.forward_to_number === "string" && body.forward_to_number.trim() ? body.forward_to_number : null;
      const sip = typeof body.sip_uri === "string" && body.sip_uri.trim() ? body.sip_uri : null;
      const cfg = { mode: mode as HandoffMode, forwardToNumber: forward, sipUri: sip, ringSeconds: ring };

      // The selected mode's target must be valid to save as 'configured'; a draft may be incomplete but never malformed.
      const issues = getAdapter(body.vendor).validateConfig(cfg).filter((i) => status === "configured" || !i.endsWith("_required"));
      if (issues.length) return json({ error: "invalid_config", issues }, 400);
      if (mode === "forward_number" && forward && !normalizeE164(forward)) return json({ error: "invalid_config", issues: ["forward_number_invalid"] }, 400);
      if (mode === "sip_uri" && sip && !parseSipUri(sip)) return json({ error: "invalid_config", issues: ["sip_uri_invalid"] }, 400);
      if (validateHandoffConfig(cfg).includes("ring_seconds_range")) return json({ error: "invalid_config", issues: ["ring_seconds_range"] }, 400);

      const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) || null : null;
      const row = {
        user_id: owner,
        vendor: body.vendor,
        handoff_mode: mode,
        forward_to_number: mode === "forward_number" ? normalizeE164(forward) : null,
        sip_uri: mode === "sip_uri" ? parseSipUri(sip)?.normalized ?? null : null,
        ring_seconds: ring,
        status,
        notes,
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await admin.from("business_phone_integrations").upsert(row, { onConflict: "user_id,vendor" }).select(COLS).single();
      if (error) return json({ error: "Could not save settings" }, 500);
      return json({ ok: true, integration: data });
    }

    case "remove": {
      if (!isPhoneVendor(body.vendor)) return json({ error: "vendor" }, 400);
      const { error } = await admin.from("business_phone_integrations").delete().eq("user_id", owner).eq("vendor", body.vendor);
      if (error) return json({ error: "Could not remove settings" }, 500);
      return json({ ok: true });
    }

    default:
      return json({ error: "Unknown action" }, 400);
  }
});
