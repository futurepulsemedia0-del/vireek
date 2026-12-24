// supabase/functions/dsar-fulfill/index.ts
//
// Fulfils VERIFIED data-subject requests from account owners (dsar-request verifies identity first).
//
//   POST { action: "export", requestId }        access: builds the ZIP (JSON + CSV), stores it in the tenant's own
//                                               region bucket, emails a signed link to the verified address.
//                                               Caller: dsar-request (service role key) or staff.
//   POST { action: "process_queue" }            picks queued / stale-lease exports and runs them (cron or staff).
//   POST { action: "purge" }                    deletes expired export files (cron or staff).
//   POST { action: "correct", requestId, table, rowId, column, value, idempotencyKey }      staff only
//   POST { action: "close", requestId, outcome: "completed"|"rejected", note, message? }    staff only
//   POST { action: "requeue", requestId }       staff only
//   POST { action: "resend_link", requestId }   staff only: fresh signed link for an unexpired export
//   POST { action: "list" }                     staff only: open requests with SLA state (no requester identity)
//
// Rules enforced in the DATABASE and re-checked here (see 20290312000100_dsar_access_correct.sql):
//   * data is released / changed only for identity_assurance = 'email_code+account_email_match'
//   * corrections only on allow-listed fields of rows the matched owner owns; every change is audited
//   * the export lands ONLY in the tenant's region (assertRegionWriteAllowed + fail-closed router);
//     if that region has no provisioned plane the request goes to manual_required, never to another region
//   * nothing is truncated: a bundle that would not hold every row is refused (manual_required)
//
// Logs carry the DSAR reference, counts and coarse error codes only. No personal data, no links.
// Deploy: supabase functions deploy dsar-fulfill   (JWT verification stays ON)
// Schedule (outside this repo, e.g. Supabase cron): process_queue every 10 min, purge daily, with the service key.

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { sendEmail } from "../_shared/notify/deliver.ts";
import { currentTarget, openPlane, VaultError } from "../_shared/trust/vault.ts";
import { assertRegionWriteAllowed, ResidencyViolationError, type DataPlane } from "../../../src/lib/trustPack/regions.ts";
import {
  EXPORT_EXCLUDE_PATTERNS, EXPORT_LINK_TTL_HOURS, EXPORT_PAGE_SIZE, EXPORT_RETENTION_DAYS, MAX_ARCHIVE_BYTES,
  MAX_ROWS_PER_TABLE, SECRET_COLUMN_PATTERN, ExportTooLargeError, buildExportArchive, type ExportTable, type Row,
} from "../_shared/compliance/dsarExport.ts";
import { mapDsarDbError, validateCorrectionInput } from "../_shared/compliance/dsarCorrection.ts";
import { brandFileUrl } from "../_shared/filesLinks.ts";
import {
  buildCorrectionDoneEmail, buildExportReadyEmail, buildRefusalEmail, exportBucketFor, exportObjectPath,
} from "../_shared/compliance/dsarLifecycle.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
const MAX_BODY_BYTES = 8 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUEUE_BATCH = 3;
const PURGE_BATCH = 50;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
const fail = (code: string, message: string, status: number) => json({ ok: false, code, message }, status);

function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

type Actor = { kind: "internal" } | { kind: "staff"; id: string };

// ------------------------------------------------------------------------------------------ export
interface ExportResult { ok: boolean; status: string; tables?: number; rows?: number }

async function runExport(admin: SupabaseClient, requestId: string): Promise<ExportResult> {
  const { data: claimData, error: claimErr } = await admin.rpc("dsar_claim_access_export", { p_dsar: requestId });
  const claim = Array.isArray(claimData) ? claimData[0] : claimData;
  if (claimErr || !claim) return { ok: false, status: "claim_failed" };
  if (claim.o_outcome !== "claimed") return { ok: claim.o_outcome === "done" || claim.o_outcome === "busy", status: claim.o_outcome };

  const reference = claim.o_reference as string;
  const ownerId = claim.o_user as string;
  const email = claim.o_email as string;
  const name = claim.o_name as string;

  const giveUp = async (state: "failed" | "manual_required", code: string): Promise<ExportResult> => {
    await admin.rpc("dsar_fail_access_export", { p_dsar: requestId, p_state: state, p_error: code });
    console.error(JSON.stringify({ event: "dsar_export_failed", reference, state, code }));
    return { ok: false, status: state };
  };

  try {
    // 1. Where may this tenant's data go? Fail closed: no fallback to another region.
    const target = await currentTarget(admin, ownerId);
    let plane: DataPlane;
    let db: SupabaseClient;
    try {
      ({ plane, db } = await openPlane(admin, ownerId, target));
    } catch (e) {
      if (e instanceof VaultError && e.code === "PLANE_UNAVAILABLE") return await giveUp("manual_required", "region_not_provisioned");
      throw e;
    }
    assertRegionWriteAllowed(target.region, plane.region);

    // 2. What exists? One catalog call, then only non-empty tables.
    const { data: inv, error: invErr } = await admin.rpc("dsar_export_inventory", { p_user: ownerId, p_exclude_patterns: EXPORT_EXCLUDE_PATTERNS });
    if (invErr || !Array.isArray(inv)) return await giveUp("failed", "inventory_failed");
    const inventory = inv as Array<{ o_table: string; o_rows: number | string; o_excluded: boolean }>;
    const excludedTables = inventory.filter((t) => t.o_excluded).map((t) => t.o_table);
    const wanted = inventory.filter((t) => !t.o_excluded && Number(t.o_rows) > 0);

    // 3. Read every row (paged). A table over the cap aborts the export: never truncate.
    const tables: ExportTable[] = [];
    let approxBytes = 0;
    for (const t of wanted) {
      const total = Number(t.o_rows);
      if (total > MAX_ROWS_PER_TABLE) return await giveUp("manual_required", "export_too_large");
      const rows: Row[] = [];
      const redacted = new Set<string>();
      for (let offset = 0; offset < total; offset += EXPORT_PAGE_SIZE) {
        const { data: page, error: pageErr } = await admin.rpc("dsar_export_page", {
          p_user: ownerId, p_table: t.o_table, p_offset: offset, p_limit: EXPORT_PAGE_SIZE,
          p_secret_pattern: SECRET_COLUMN_PATTERN, p_exclude_patterns: EXPORT_EXCLUDE_PATTERNS,
        });
        if (pageErr || !page) return await giveUp("failed", "page_failed");
        const batch = page.rows as Row[];
        for (const c of page.redacted_columns as string[]) redacted.add(c);
        for (const r of batch) rows.push(r);
        approxBytes += JSON.stringify(batch).length;
        // JSON + CSV roughly double the payload; stop before memory becomes a problem.
        if (approxBytes * 2 > MAX_ARCHIVE_BYTES) return await giveUp("manual_required", "export_too_large");
        if (batch.length < EXPORT_PAGE_SIZE) break;
      }
      // Rows were counted before reading; if the table changed meanwhile the export still reflects one consistent read per page.
      tables.push({ name: t.o_table, rows, redactedColumns: [...redacted] });
    }

    // 4. Sealed (customer-key) items cannot be decrypted into the bundle: count them so the manifest says so.
    const { count: sealed } = await admin.from("sealed_inventory").select("id", { count: "exact", head: true })
      .eq("user_id", ownerId).is("purge_requested_at", null);

    const generatedAt = new Date();
    const archive = await buildExportArchive({ reference, generatedAt, ownerId, tables, excludedTables, sealedItems: sealed ?? 0 });

    // 5. Store in the tenant's own region, private bucket, tenant-scoped path.
    const bucket = exportBucketFor(plane.region);
    const path = exportObjectPath(ownerId, requestId);
    const { error: upErr } = await db.storage.from(bucket).upload(path, archive.bytes, { contentType: "application/zip", upsert: true });
    if (upErr) return await giveUp("failed", "upload_failed");

    const { data: signed, error: signErr } = await db.storage.from(bucket).createSignedUrl(path, EXPORT_LINK_TTL_HOURS * 3600);
    if (signErr || !signed?.signedUrl) return await giveUp("failed", "sign_failed");

    // 6. Tell the requester. If the email cannot be sent the request stays open and retryable.
    const mail = buildExportReadyEmail({ name, reference, url: brandFileUrl(signed.signedUrl, null), sizeBytes: archive.bytes.length });
    const sent = await sendEmail(email, mail.subject, mail.html, mail.text);
    if (!sent.ok) return await giveUp("failed", "email_failed");

    const { error: finErr } = await admin.rpc("dsar_finish_access_export", {
      p_dsar: requestId, p_region: plane.region, p_bucket: bucket, p_path: path, p_sha256: archive.sha256,
      p_bytes: archive.bytes.length, p_tables: archive.tableCount, p_rows: archive.rowCount,
      p_expires: new Date(generatedAt.getTime() + EXPORT_RETENTION_DAYS * 86_400_000).toISOString(),
    });
    if (finErr) return await giveUp("failed", "finish_failed");

    console.log(JSON.stringify({ event: "dsar_export_delivered", reference, tables: archive.tableCount, rows: archive.rowCount, bytes: archive.bytes.length, region: plane.region }));
    return { ok: true, status: "delivered", tables: archive.tableCount, rows: archive.rowCount };
  } catch (e) {
    if (e instanceof ExportTooLargeError) return await giveUp("manual_required", "export_too_large");
    if (e instanceof ResidencyViolationError) return await giveUp("manual_required", "residency_violation");
    console.error(JSON.stringify({ event: "dsar_export_exception", reference, name: e instanceof Error ? e.name : "unknown" }));
    return await giveUp("failed", "export_error");
  }
}

// ------------------------------------------------------------------------------------------ purge
async function purgeExpired(admin: SupabaseClient): Promise<{ purged: number; failed: number }> {
  const { data } = await admin.from("dsar_exports")
    .select("id, region, bucket, object_path")
    .is("purged_at", null).lt("expires_at", new Date().toISOString()).limit(PURGE_BATCH);
  let purged = 0, failed = 0;
  for (const row of data ?? []) {
    try {
      const ownerId = String(row.object_path).split("/")[0];
      if (!UUID_RE.test(ownerId)) { failed++; continue; }
      const target = await currentTarget(admin, ownerId);
      if (target.region !== row.region) { failed++; continue; } // tenant moved: leave it for staff, never guess a plane
      const { db } = await openPlane(admin, ownerId, target);
      const { error } = await db.storage.from(row.bucket).remove([row.object_path]);
      if (error) { failed++; continue; }
      await admin.from("dsar_exports").update({ purged_at: new Date().toISOString() }).eq("id", row.id);
      purged++;
    } catch {
      failed++;
    }
  }
  return { purged, failed };
}

// ------------------------------------------------------------------------------------------ handler
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return fail("method_not_allowed", "Method not allowed.", 405);

  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!url || !anon || !svc) return fail("server_not_configured", "Server is not configured.", 500);

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return fail("unauthorized", "Unauthorized.", 401);
  const token = auth.slice(7);
  const admin = createClient(url, svc, { auth: { persistSession: false, autoRefreshToken: false } });

  let actor: Actor;
  if (timingSafeEqual(token, svc)) {
    actor = { kind: "internal" };
  } else {
    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: uErr } = await caller.auth.getUser();
    if (uErr || !u?.user) return fail("unauthorized", "Invalid or expired session.", 401);
    const { data: staff } = await admin.from("profiles").select("is_staff").eq("id", u.user.id).maybeSingle();
    if (!staff?.is_staff) return fail("forbidden", "Staff only.", 403);
    actor = { kind: "staff", id: u.user.id };
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return fail("too_large", "Request is too large.", 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("invalid_json", "Invalid JSON body.", 400);
  }
  const action = body.action;
  const requestId = typeof body.requestId === "string" && UUID_RE.test(body.requestId) ? body.requestId.toLowerCase() : null;

  // ---- actions open to the internal caller (dsar-request / cron) and to staff
  if (action === "export") {
    if (!requestId) return fail("validation", "requestId must be a UUID.", 422);
    const r = await runExport(admin, requestId);
    const status = r.status === "not_found" ? 404 : r.status === "not_eligible" ? 409 : 200;
    return json({ ok: r.ok, ...r }, status);
  }
  if (action === "process_queue") {
    const { data } = await admin.from("data_subject_requests").select("id")
      .eq("request_kind", "access").eq("status", "in_progress")
      .or(`fulfilment_state.eq.queued,and(fulfilment_state.eq.processing,fulfilment_lease_until.lt.${new Date().toISOString()})`)
      .order("due_at", { ascending: true }).limit(QUEUE_BATCH);
    const results: string[] = [];
    for (const row of data ?? []) results.push((await runExport(admin, row.id)).status);
    return json({ ok: true, processed: results.length, results });
  }
  if (action === "purge") {
    return json({ ok: true, ...(await purgeExpired(admin)) });
  }

  // ---- staff-only actions
  if (actor.kind !== "staff") return fail("forbidden", "Staff only.", 403);
  const staffId = actor.id;

  if (action === "list") {
    const { data, error } = await admin.from("dsar_sla_overview").select("*")
      .in("status", ["in_progress"]).order("due_at", { ascending: true }).limit(100);
    if (error) return fail("server_error", "Could not read the queue.", 500);
    return json({ ok: true, requests: data });
  }

  if (action === "requeue") {
    if (!requestId) return fail("validation", "requestId must be a UUID.", 422);
    const { data, error } = await admin.rpc("dsar_requeue_access_export", { p_dsar: requestId, p_actor: staffId });
    if (error) return fail("server_error", "Could not requeue.", 500);
    return data === true ? json({ ok: true }) : fail("not_eligible", "Only failed or manual access requests can be requeued.", 409);
  }

  if (action === "correct") {
    const v = validateCorrectionInput(body);
    if (!v.ok) return fail(v.code, v.error, 422);
    const { data, error } = await admin.rpc("dsar_apply_correction", {
      p_dsar: v.value.requestId, p_table: v.value.table, p_row: v.value.rowId, p_column: v.value.column,
      p_value: v.value.value, p_actor: staffId, p_idempotency: v.value.idempotencyKey,
    });
    if (error) {
      const m = mapDsarDbError(error.message);
      if (m.status === 500) console.error(JSON.stringify({ event: "dsar_correct_failed", code: error.code }));
      return fail(m.code, m.message, m.status);
    }
    const row = Array.isArray(data) ? data[0] : data;
    return json({ ok: true, outcome: row?.o_outcome, correctionId: row?.o_correction_id ?? null });
  }

  if (action === "close") {
    if (!requestId) return fail("validation", "requestId must be a UUID.", 422);
    const outcome = body.outcome;
    if (outcome !== "completed" && outcome !== "rejected") return fail("validation", "outcome must be completed or rejected.", 422);
    const note = typeof body.note === "string" ? body.note : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (outcome === "rejected" && message.length < 10) return fail("validation", "A message for the requester (10+ characters) is required.", 422);

    const { error } = await admin.rpc("dsar_close_request", { p_dsar: requestId, p_outcome: outcome, p_note: note, p_actor: staffId });
    if (error) {
      const m = mapDsarDbError(error.message);
      return fail(m.code, m.message, m.status);
    }
    // Tell the requester (best effort: the closed request is already the durable record).
    const { data: d } = await admin.from("data_subject_requests")
      .select("reference, requester_email, requester_name, request_kind").eq("id", requestId).maybeSingle();
    if (d) {
      if (outcome === "rejected") {
        const m = buildRefusalEmail({ name: d.requester_name, reference: d.reference, reason: message });
        await sendEmail(d.requester_email, m.subject, m.html, m.text).catch(() => undefined);
      } else if (d.request_kind === "correct") {
        const { data: fixes } = await admin.from("dsar_corrections").select("table_name, column_name").eq("dsar_id", requestId);
        const m = buildCorrectionDoneEmail({ name: d.requester_name, reference: d.reference, fields: (fixes ?? []).map((f) => `${f.table_name}.${f.column_name}`) });
        await sendEmail(d.requester_email, m.subject, m.html, m.text).catch(() => undefined);
      }
    }
    return json({ ok: true });
  }

  if (action === "resend_link") {
    if (!requestId) return fail("validation", "requestId must be a UUID.", 422);
    const { data: ex } = await admin.from("dsar_exports").select("region, bucket, object_path, bytes, expires_at, purged_at").eq("dsar_id", requestId).maybeSingle();
    if (!ex || ex.purged_at || new Date(ex.expires_at) < new Date()) return fail("not_found", "There is no unexpired export for this request.", 404);
    const { data: d } = await admin.from("data_subject_requests").select("reference, requester_email, requester_name, matched_user_id").eq("id", requestId).maybeSingle();
    if (!d?.matched_user_id) return fail("not_found", "Request not found.", 404);
    try {
      const target = await currentTarget(admin, d.matched_user_id);
      if (target.region !== ex.region) return fail("region_mismatch", "The tenant's region changed since the export; regenerate it.", 409);
      const { db } = await openPlane(admin, d.matched_user_id, target);
      const { data: signed, error } = await db.storage.from(ex.bucket).createSignedUrl(ex.object_path, EXPORT_LINK_TTL_HOURS * 3600);
      if (error || !signed?.signedUrl) return fail("server_error", "Could not create a link.", 500);
      const m = buildExportReadyEmail({ name: d.requester_name, reference: d.reference, url: brandFileUrl(signed.signedUrl, null), sizeBytes: Number(ex.bytes) });
      const sent = await sendEmail(d.requester_email, m.subject, m.html, m.text);
      if (!sent.ok) return fail("email_unavailable", "The email could not be sent.", 503);
      await admin.rpc("dsar_log_event", { p_dsar: requestId, p_event: "export_link_resent", p_detail: {}, p_actor: `staff:${staffId}` });
      return json({ ok: true });
    } catch {
      return fail("server_error", "Could not create a link.", 500);
    }
  }

  return fail("bad_action", "Unknown action.", 400);
});
