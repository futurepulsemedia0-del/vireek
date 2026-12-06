import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { decryptTin, encryptTin, importKey, KEY_VERSION } from "../_shared/tax1099/crypto.ts";
import { buildFilingCsv, type ReportPayee } from "../_shared/tax1099/csv.ts";
import { validateTin } from "../_shared/tax1099/tin.ts";

// Authenticated actions (JWT required — do NOT deploy with --no-verify-jwt):
//   { action: 'save_tin',  payee_id, tin, tin_type: 'ssn'|'ein' }   owner or team member with can_view_billing
//   { action: 'export',    tax_year, include_full_tin?: boolean }  full TINs: ACCOUNT OWNER ONLY. Returns { filename, csv, exported, skipped }.
// TINs are validated, AES-256-GCM encrypted (TAX_TIN_ENCRYPTION_KEY) and never logged or returned except inside an owner's audited export.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
class HttpError extends Error { constructor(public status: number, message: string) { super(message); } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) throw new HttpError(401, "Missing Authorization header.");
    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) throw new HttpError(401, "Invalid or expired session.");
    const caller = userData.user;

    // Owner = the caller has their own profile. Otherwise a team member with billing permission acts for their account owner.
    const { data: profile } = await admin.from("profiles").select("id").eq("id", caller.id).maybeSingle();
    let ownerId = profile?.id as string | undefined;
    const isOwner = !!ownerId;
    if (!ownerId) {
      const { data: member } = await admin.from("team_members").select("account_owner_id, permissions").eq("member_email", caller.email ?? "").maybeSingle();
      if (!member?.account_owner_id || !member.permissions?.can_view_billing) throw new HttpError(403, "You don't have permission to manage 1099 data.");
      ownerId = member.account_owner_id as string;
    }

    const body = await req.json().catch(() => ({}));
    const key = await importKey(Deno.env.get("TAX_TIN_ENCRYPTION_KEY")).catch(() => { throw new HttpError(500, "TIN storage isn't configured on this server yet (missing TAX_TIN_ENCRYPTION_KEY)."); });

    if (body.action === "save_tin") {
      const payeeId = String(body.payee_id ?? "");
      if (!UUID.test(payeeId)) throw new HttpError(400, "Invalid payee.");
      const check = validateTin(String(body.tin ?? ""), String(body.tin_type ?? ""));
      if (!check.ok) throw new HttpError(400, check.reason === "format" ? "A TIN has exactly 9 digits." : check.reason === "type" ? "Choose SSN or EIN." : "That TIN is not valid.");
      const { data: payee } = await admin.from("tax_payees").select("id").eq("id", payeeId).eq("user_id", ownerId).maybeSingle();
      if (!payee) throw new HttpError(404, "Payee not found.");
      const enc = await encryptTin(check.digits, ownerId, payeeId, key);
      const { error } = await admin.rpc("tax_payee_set_tin", { p_owner: ownerId, p_actor: caller.id, p_payee: payeeId, p_enc: enc, p_type: body.tin_type, p_last4: check.last4, p_key_version: KEY_VERSION });
      if (error) throw error;
      return json({ ok: true, tin_last4: check.last4 });
    }

    if (body.action === "export") {
      const year = Number(body.tax_year);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) throw new HttpError(400, "Invalid tax year.");
      const full = body.include_full_tin === true;
      if (full && !isOwner) throw new HttpError(403, "Only the account owner can export full TINs.");

      const { data: report, error: repError } = await admin.rpc("_tax_1099_report", { p_owner: ownerId, p_year: year });
      if (repError) throw repError;
      const payees = ((report?.payees ?? []) as ReportPayee[]).filter((p) => p.needs_filing);

      let tins: Map<string, string> | undefined;
      if (full && payees.length > 0) {
        tins = new Map();
        const { data: rows, error: tinError } = await admin.from("tax_payee_tins").select("payee_id, tin_encrypted").eq("user_id", ownerId).in("payee_id", payees.map((p) => p.id));
        if (tinError) throw tinError;
        for (const r of rows ?? []) {
          try { tins.set(r.payee_id as string, await decryptTin(r.tin_encrypted as string, ownerId, r.payee_id as string, key)); }
          catch { /* surfaces as 'tin_unreadable' in the skipped list; never log the value */ }
        }
      }
      const built = buildFilingCsv({ year, payees, tins });
      const { error: auditError } = await admin.rpc("tax_1099_record_export", { p_owner: ownerId, p_actor: caller.id, p_year: year, p_rows: built.exported, p_full_tin: full, p_sha256: await sha256Hex(built.csv) });
      if (auditError) throw auditError; // no audit trail, no file
      return json({ ok: true, filename: `1099-${year}-${full ? "full" : "masked"}.csv`, csv: built.csv, exported: built.exported, skipped: built.skipped });
    }

    throw new HttpError(400, "Unknown action.");
  } catch (error) {
    if (error instanceof HttpError) return json({ error: error.message }, error.status);
    console.error(JSON.stringify({ event: "tax_1099_actions_failed", error: error instanceof Error ? error.message : String(error) }));
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
});
