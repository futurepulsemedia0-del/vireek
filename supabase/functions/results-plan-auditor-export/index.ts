// supabase/functions/results-plan-auditor-export/index.ts
//
// Owner-only (Authorization: Bearer <jwt>). Produces a DE-IDENTIFIED evidence package from the caller's own Proof Ledger for an
// external auditor (see docs/trust/independent-validation.md). POST {from_seq?, to_seq?, recipient?, purpose?}
//   -> { filename, package: { manifest, rows } }
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, PROOF_EXPORT_PSEUDONYM_SECRET (>= 32 random characters; never returned or logged).
// Rules: tenant = get_account_owner_id() and must equal the caller (team members cannot export); every service-role query is scoped by user_id;
// an audit row is written BEFORE any ledger row is read; a ledger that fails its own integrity check is NOT exported.

import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { derivePseudonymKey, deidentifyRows, DeidentificationError, K_MIN, type LedgerRowIn } from "../_shared/results-plan/deidentify.ts";
import { buildPackage, MAX_PACKAGE_ROWS } from "../_shared/results-plan/evidencePackage.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const PAGE = 1000;
const MAX_EXPORTS_PER_HOUR = 6;
const METHOD_DOCUMENT = "docs/methodology/outcome-verification.md";
const CTRL = /[\u0000-\u001f\u007f]/;

function text(v: unknown, max: number): string | null | "bad" {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") return "bad";
  const t = v.trim();
  return t.length > max || CTRL.test(t) ? "bad" : t || null;
}
function seq(v: unknown): number | null | "bad" {
  if (v === undefined || v === null) return null;
  return typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= Number.MAX_SAFE_INTEGER ? v : "bad";
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await userClient.auth.getUser();
  if (!u?.user) return json({ error: "Unauthorized" }, 401);
  const { data: ownerId } = await userClient.rpc("get_account_owner_id");
  if (!ownerId || ownerId !== u.user.id) return json({ error: "Only the account owner can export evidence." }, 403);

  const secret = Deno.env.get("PROOF_EXPORT_PSEUDONYM_SECRET") ?? "";
  if (secret.length < 32) return json({ error: "Evidence export is not configured." }, 503); // fail closed: never fall back to a weak key

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const fromSeq = seq(body.from_seq), toSeq = seq(body.to_seq), recipient = text(body.recipient, 120), purpose = text(body.purpose, 300);
  if (fromSeq === "bad" || toSeq === "bad" || recipient === "bad" || purpose === "bad") return json({ error: "Invalid input" }, 400);
  if (fromSeq !== null && toSeq !== null && fromSeq > toSeq) return json({ error: "from_seq must not exceed to_seq" }, 400);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

  const since = new Date(Date.now() - 3_600_000).toISOString();
  const { count } = await admin.from("proof_export_audit").select("id", { count: "exact", head: true }).eq("user_id", ownerId).gte("created_at", since);
  if ((count ?? 0) >= MAX_EXPORTS_PER_HOUR) return json({ error: "Too many exports. Try again later." }, 429);

  // Audit first: the request is on record even if everything after this fails.
  const { data: audit, error: auditErr } = await admin.from("proof_export_audit").insert({
    user_id: ownerId, requested_by: u.user.id, status: "started", recipient, purpose, from_seq: fromSeq, to_seq: toSeq,
  }).select("id").single();
  if (auditErr || !audit) { console.error("auditor-export audit insert failed", auditErr?.message); return json({ error: "Could not start the export." }, 500); }
  const exportId = (audit as { id: string }).id;

  const finish = async (status: "completed" | "failed", patch: Record<string, unknown>) => {
    const { error } = await admin.from("proof_export_audit").update({ status, completed_at: new Date().toISOString(), ...patch }).eq("id", exportId).eq("user_id", ownerId).eq("status", "started");
    if (error) console.error("auditor-export audit finish failed", error.message);
  };
  const fail = async (code: string, status: number, message: string) => { await finish("failed", { error_code: code }); return json({ error: message }, status); };

  try {
    // 1. Integrity gate: a chain that does not verify is never packaged.
    const { data: chk, error: chkErr } = await admin.rpc("proof_ledger_verify", { p_user: ownerId });
    if (chkErr || !chk) return await fail("VERIFY_FAILED", 500, "Could not verify the ledger.");
    const v = chk as { ok: boolean; checked: number; first_bad_seq: number | null };
    if (!v.ok) return await fail("CHAIN_INTEGRITY", 409, "The ledger failed its integrity check, so it was not exported. Contact support.");
    const attestation = { ok: true, checked: v.checked, first_bad_seq: null, at: new Date().toISOString() };

    // 2. Read the range (bounded by what was verified, so attestation and rows describe the same chain).
    const lo = fromSeq ?? 1, hi = Math.min(toSeq ?? v.checked, v.checked);
    const rows: LedgerRowIn[] = [];
    let after = lo - 1;
    while (after < hi) {
      const { data, error } = await admin.from("proof_ledger")
        .select("seq,job_id,event_type,idempotency_key,rule_version,evidence,prev_hash,hash,created_at")
        .eq("user_id", ownerId).gt("seq", after).lte("seq", hi).order("seq", { ascending: true }).limit(PAGE);
      if (error) return await fail("READ_FAILED", 500, "Could not read the ledger.");
      const page = (data ?? []) as LedgerRowIn[];
      if (page.length === 0) break;
      rows.push(...page);
      if (rows.length > MAX_PACKAGE_ROWS) return await fail("PACKAGE_TOO_LARGE", 413, `Too many entries. Export at most ${MAX_PACKAGE_ROWS} at a time using from_seq and to_seq.`);
      after = page[page.length - 1].seq;
    }

    // 3. De-identify (allowlist + final scan) and assemble.
    const key = await derivePseudonymKey(secret, exportId);
    const report = await deidentifyRows(rows, key, K_MIN);
    const pkg = await buildPackage({ exportId, generatedAt: new Date().toISOString(), report, attestation, kMin: K_MIN, methodDocument: METHOD_DOCUMENT });
    if (!pkg.manifest.contiguous) return await fail("GAP_DETECTED", 409, "The selected range is not continuous, so it was not exported. Contact support.");

    await finish("completed", { row_count: pkg.manifest.row_count, rows_sha256: pkg.manifest.rows_sha256, head_hash: pkg.manifest.head_hash, deid_version: pkg.manifest.deid_version });
    return json({ filename: `vireek-evidence-package-${exportId.slice(0, 8)}.json`, package: pkg });
  } catch (e) {
    const code = e instanceof DeidentificationError ? "DEID_BLOCKED" : "UNEXPECTED";
    console.error("auditor-export failed", code, e instanceof Error ? e.name : "error"); // never log row content
    return await fail(code, code === "DEID_BLOCKED" ? 422 : 500, code === "DEID_BLOCKED" ? "The export was blocked because it could not be de-identified safely. Contact support." : "Export failed.");
  }
});
