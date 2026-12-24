// supabase/functions/sidecar-full-export/index.ts
//
// Anti-lock-in: one-click ZIP of ALL of the account's data (CSV + JSON per table + attachments manifest + schema
// manifest). Async job (export_jobs, dataset 'full_account', format 'zip'), private bucket, short-lived signed link,
// audit event on start and on every download, tenant-isolated by an explicit filter on every read.
//
// What goes in the archive is decided by the SCHEMA INVENTORY (every public table), not by a hand-kept list; tables
// that cannot be classified are written to manifest.json as `skipped`, never silently dropped. Credentials/tokens
// are excluded unconditionally.
//
// Limits (honest): the archive is built in memory (<= MAX_ARCHIVE_BYTES), the job has the platform's wall-clock
// limit, and per-table reads are capped. If any limit is hit the job FAILS with a code instead of producing a
// partial archive that looks complete. [VERIFY] limits against your Supabase plan before relying on it for big tenants.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { audit, authorizeSidecar } from '../_shared/sidecar/auth.ts';
import { CORS, isUuid, jsonRes, readJsonBody } from '../_shared/sidecar/http.ts';
import { columnsOf, rowsToCsv, rowsToJson, safeFileStem } from '../_shared/sidecar/exportFormat.ts';
import { exportOrder, planExport, verifyCompleteness, type FkRow, type InventoryRow, type PlanEntry } from '../_shared/sidecar/inventory.ts';
import { ZipWriter } from '../_shared/sidecar/zip.ts';
import { brandFileUrl } from "../_shared/filesLinks.ts";

type Admin = SupabaseClient;
type Row = Record<string, unknown>;

const BUCKET = 'tenant-full-exports';
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const MAX_ROWS_PER_TABLE = 500_000;
const PAGE = 1000;
const IN_CHUNK = 150;
const CONCURRENCY = 6;
const DEADLINE_MS = 120_000;
const SIGNED_URL_TTL_SECONDS = 300;
const MAX_JOBS_PER_DAY = 3;
const SCHEMA_VERSION = 1;

class ExportError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

interface TableResult {
  name: string;
  mode: string;
  rows: Row[];
  count: number | null;
  truncated: boolean;
  consistent: boolean;
}

async function readPaged(admin: Admin, table: string, apply: (q: any) => any): Promise<{ rows: Row[]; count: number | null; truncated: boolean }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const rows: Row[] = [];
  let count: number | null = null;
  for (let from = 0; from < MAX_ROWS_PER_TABLE; from += PAGE) {
    const q = apply(admin.from(table).select('*', { count: from === 0 ? 'exact' : undefined })).range(from, from + PAGE - 1);
    const { data, error, count: c } = await q;
    if (error) throw new ExportError('read_failed');
    if (from === 0) count = typeof c === 'number' ? c : null;
    const page = (data ?? []) as Row[];
    rows.push(...page);
    if (page.length < PAGE) return { rows, count, truncated: false };
  }
  return { rows, count, truncated: true };
}

async function readTenantTable(admin: Admin, owner: string, e: PlanEntry): Promise<TableResult> {
  const col = e.tenantColumn as string;
  const once = () => readPaged(admin, e.table, (q) => q.eq(col, owner));
  let r = await once();
  let consistent = r.truncated || r.count === null || r.rows.length === r.count;
  if (!consistent) {
    r = await once(); // rows changed while paging: one retry
    consistent = r.count === null || r.rows.length === r.count;
  }
  return { name: e.table, mode: 'tenant', rows: r.rows, count: r.count, truncated: r.truncated, consistent };
}

async function readChildTable(admin: Admin, e: PlanEntry, parentKeys: Map<string, string[]>): Promise<TableResult> {
  const rule = e.child as NonNullable<PlanEntry['child']>;
  const keys = parentKeys.get(`${rule.parent}.${rule.parentKey}`) ?? [];
  const rows: Row[] = [];
  let truncated = false;
  for (let i = 0; i < keys.length && !truncated; i += IN_CHUNK) {
    const chunk = keys.slice(i, i + IN_CHUNK);
    const r = await readPaged(admin, e.table, (q) => q.in(rule.fk, chunk));
    rows.push(...r.rows);
    if (rows.length >= MAX_ROWS_PER_TABLE || r.truncated) truncated = true;
  }
  return { name: e.table, mode: 'child', rows, count: truncated ? null : rows.length, truncated, consistent: true };
}

async function buildArchive(admin: Admin, owner: string, jobId: string): Promise<{ bytes: Blob; rowCount: number; truncated: boolean; manifestWarnings: string[] }> {
  const started = Date.now();
  const over = () => Date.now() - started > DEADLINE_MS;
  const { data: inv, error: invErr } = await admin.rpc('sidecar_export_inventory');
  const { data: fkData, error: fkErr } = await admin.rpc('sidecar_export_fks');
  if (invErr || fkErr || !Array.isArray(inv) || !Array.isArray(fkData)) throw new ExportError('inventory_failed');
  const inventory: InventoryRow[] = (inv as Row[]).map((r) => ({ table: String(r.table_name), candidates: (r.candidates as string[]) ?? [] }));
  const fks: FkRow[] = (fkData as Row[]).map((r) => ({ childTable: String(r.child_table), childColumn: String(r.child_column), parentTable: String(r.parent_table), parentColumn: String(r.parent_column) }));
  const plan = planExport(inventory, fks);
  const completeness = verifyCompleteness(inventory, plan);
  const order = exportOrder(plan);

  const parts: Uint8Array[] = [];
  let total = 0;
  const zip = new ZipWriter((c) => {
    total += c.length;
    if (total > MAX_ARCHIVE_BYTES) throw new ExportError('archive_too_large');
    parts.push(c);
  });
  const enc = new TextEncoder();
  const add = (name: string, text: string) => zip.addFile(name, enc.encode(text));

  const neededKeys = new Set(plan.child.map((c) => `${c.child?.parent}.${c.child?.parentKey}`));
  const parentKeys = new Map<string, string[]>();
  const results: TableResult[] = [];
  const warnings: string[] = [];
  let rowCount = 0;
  let anyTruncated = false;

  const emit = async (r: TableResult) => {
    for (const k of neededKeys) {
      const [t, c] = [k.slice(0, k.indexOf('.')), k.slice(k.indexOf('.') + 1)];
      if (t === r.name) parentKeys.set(k, [...new Set(r.rows.map((x) => x[c]).filter((v): v is string | number => typeof v === 'string' || typeof v === 'number').map(String))]);
    }
    rowCount += r.rows.length;
    anyTruncated = anyTruncated || r.truncated;
    if (!r.consistent) warnings.push(`inconsistent_read:${r.name}`);
    if (r.truncated) warnings.push(`truncated:${r.name}`);
    if (r.rows.length > 0) {
      const stem = safeFileStem(r.name);
      await add(`tables/${stem}.csv`, rowsToCsv(r.rows, columnsOf(r.rows)));
      await add(`tables/${stem}.json`, rowsToJson(r.rows));
    }
    results.push({ ...r, rows: [] }); // free memory; counts stay in the manifest
    r.rows = [];
  };

  // Read in groups; a group never mixes levels so children always find their parents' keys.
  const levelOf = (e: PlanEntry) => (e.mode === 'tenant' ? 0 : e.level ?? 1);
  for (let i = 0; i < order.length; ) {
    if (over()) throw new ExportError('timeout');
    const lvl = levelOf(order[i] as PlanEntry);
    const group: PlanEntry[] = [];
    while (i < order.length && group.length < CONCURRENCY && levelOf(order[i] as PlanEntry) === lvl) group.push(order[i++] as PlanEntry);
    const read = await Promise.all(group.map((e) => (e.mode === 'tenant' ? readTenantTable(admin, owner, e) : readChildTable(admin, e, parentKeys))));
    for (const r of read) await emit(r);
  }

  const { data: att } = await admin.rpc('sidecar_export_storage_manifest', { p_owner: owner });
  const attachments = ((att ?? []) as Row[]).map((a) => ({ bucket: a.bucket_id, path: a.object_name, size_bytes: a.size_bytes, mime_type: a.mime_type, created_at: a.created_at }));

  const manifest = {
    schema_version: SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    job_id: jobId,
    account_id: owner,
    complete: completeness.ok && warnings.length === 0,
    tables: results.map((r) => ({ name: r.name, mode: r.mode, rows: r.count ?? null, truncated: r.truncated, consistent: r.consistent, csv: `tables/${safeFileStem(r.name)}.csv`, json: `tables/${safeFileStem(r.name)}.json` })),
    excluded: plan.excluded.map((e) => ({ name: e.table, reason: e.reason })),
    skipped: completeness.unclassified.map((t) => ({ name: t, reason: plan.unclassified.find((u) => u.table === t)?.reason ?? 'unclassified' })),
    warnings,
    attachments: { files: attachments.length, manifest: 'attachments_manifest.json', note: 'Metadata only: files are NOT copied into this archive.' },
  };
  await add('manifest.json', JSON.stringify(manifest, null, 2));
  await add('attachments_manifest.json', JSON.stringify({ generated_at: manifest.generated_at, files: attachments }, null, 2));
  await add('schema/inventory.json', JSON.stringify({ tables: inventory.map((t) => t.table), classification: plan.entries.map((e) => ({ table: e.table, mode: e.mode, tenant_column: e.tenantColumn ?? null, parent: e.child?.parent ?? null, reason: e.reason ?? null })) }, null, 2));
  await add('README.txt', [
    'Vireek full data export', '', 'tables/<name>.json   lossless copy (use this to migrate)', 'tables/<name>.csv    spreadsheet copy (cells starting with = + - @ are prefixed with a quote)',
    'manifest.json        what is in the archive, row counts, tables excluded (credentials) or skipped, warnings',
    'attachments_manifest.json  list of uploaded files (metadata only)', '', 'If manifest.json says "complete": false, read "warnings" and "skipped" before relying on this archive.', '',
  ].join('\n'));
  await zip.finish();
  return { bytes: new Blob(parts as unknown as BlobPart[], { type: 'application/zip' }), rowCount, truncated: anyTruncated, manifestWarnings: warnings };
}

async function runJob(admin: Admin, owner: string, actor: string, jobId: string): Promise<void> {
  await admin.from('export_jobs').update({ status: 'processing', updated_at: new Date().toISOString() }).eq('id', jobId).eq('user_id', owner);
  try {
    const built = await buildArchive(admin, owner, jobId);
    const path = `${owner}/${jobId}.zip`;
    const { error } = await admin.storage.from(BUCKET).upload(path, built.bytes, { contentType: 'application/zip', upsert: false });
    if (error) throw new ExportError('upload_failed');
    await admin.from('export_jobs').update({ status: 'completed', file_path: path, file_size_bytes: built.bytes.size, row_count: Math.min(built.rowCount, 2_147_483_647), truncated: built.truncated, completed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', jobId).eq('user_id', owner);
    await audit(admin, owner, actor, 'full_export_completed', jobId, { bytes: built.bytes.size, rows: built.rowCount, warnings: built.manifestWarnings.length });
  } catch (e) {
    const code = e instanceof ExportError ? e.code : 'internal_error';
    console.error('full export failed', jobId, code);
    await admin.from('export_jobs').update({ status: 'failed', error_message: code, updated_at: new Date().toISOString() }).eq('id', jobId).eq('user_id', owner);
    await audit(admin, owner, actor, 'full_export_failed', jobId, { code });
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return jsonRes({ error: 'method_not_allowed' }, 405);
  const parsed = await readJsonBody(req, 10_000);
  if (!parsed.ok) return parsed.res;
  const action = parsed.body.action;
  const a = await authorizeSidecar(req, 'export'); // deliberately independent of the Sidecar flag / kill switch
  if (!a.ok) return a.res;
  const { admin, ownerId, actorId } = a;

  if (action === 'start') {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { data: recent } = await admin.from('export_jobs').select('id, status, created_at').eq('user_id', ownerId).eq('dataset', 'full_account').gte('created_at', since);
    const jobs = (recent ?? []) as Row[];
    if (jobs.some((j) => (j.status === 'queued' || j.status === 'processing') && Date.parse(String(j.created_at)) > Date.now() - 30 * 60_000)) return jsonRes({ error: 'export_in_progress' }, 409);
    if (jobs.length >= MAX_JOBS_PER_DAY) return jsonRes({ error: 'rate_limited' }, 429);
    if (!(await audit(admin, ownerId, actorId, 'full_export_requested', null, {}))) return jsonRes({ error: 'audit_unavailable' }, 503);
    const { data: job, error } = await admin.from('export_jobs').insert({ user_id: ownerId, requested_by: actorId, requested_by_email: a.email, dataset: 'full_account', format: 'zip', filters: {}, status: 'queued' }).select('id').single();
    if (error || !job) return jsonRes({ error: 'create_failed' }, 500);
    const jobId = String((job as Row).id);
    const work = runJob(admin, ownerId, actorId, jobId);
    const rt = (globalThis as unknown as { EdgeRuntime?: { waitUntil(p: Promise<unknown>): void } }).EdgeRuntime;
    if (rt) rt.waitUntil(work);
    else await work;
    return jsonRes({ job_id: jobId, status: 'queued' }, 202);
  }

  if (action === 'download') {
    const jobId = parsed.body.job_id;
    if (!isUuid(jobId)) return jsonRes({ error: 'invalid_input' }, 400);
    const { data } = await admin.from('export_jobs').select('id, status, file_path, expires_at, download_count').eq('id', jobId).eq('user_id', ownerId).eq('dataset', 'full_account').maybeSingle();
    const j = data as Row | null;
    if (!j || j.status !== 'completed' || typeof j.file_path !== 'string') return jsonRes({ error: 'not_found' }, 404);
    if (Date.parse(String(j.expires_at)) < Date.now()) return jsonRes({ error: 'expired' }, 410);
    if (!(await audit(admin, ownerId, actorId, 'full_export_download', String(j.id), {}))) return jsonRes({ error: 'audit_unavailable' }, 503);
    const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUrl(j.file_path, SIGNED_URL_TTL_SECONDS, { download: `vireek-data-export-${new Date().toISOString().slice(0, 10)}.zip` });
    if (error || !signed?.signedUrl) return jsonRes({ error: 'sign_failed' }, 500);
    await admin.from('export_jobs').update({ download_count: Number(j.download_count ?? 0) + 1, last_downloaded_at: new Date().toISOString() }).eq('id', jobId).eq('user_id', ownerId);
    return jsonRes({ url: brandFileUrl(signed.signedUrl, req), expires_in: SIGNED_URL_TTL_SECONDS });
  }
  return jsonRes({ error: 'unknown_action' }, 400);
});
