// supabase/functions/sidecar-api/index.ts
//
// Sidecar Mode API (service role behind a per-request permission + feature-flag + kill-switch check).
// POST { action, ... }.  Actions:
//   create_source · start_run · ingest_batch · finish_run · qbo_pull · suggest_matches · decide_match
//   run_reconciliation · run_advisories · run_parallel_report · resolve_item · update_source_settings · disconnect_source
//
// Principles: the owner id comes from the JWT (never the body); every row is re-validated server-side; every state
// change writes an audit event (ids/counts only, never PII); read-only toward external systems (no write-back);
// errors are returned as short codes, never as raw database or vendor messages.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.57.4';
import { audit, authorizeSidecar, type AuthOk } from '../_shared/sidecar/auth.ts';
import { CORS, isUuid, jsonRes, readJsonBody } from '../_shared/sidecar/http.ts';
import { MAX_BATCH_ROWS, toRpcRows, validateBatch } from '../_shared/sidecar/ingest.ts';
import { buildMatchIndex, suggestMatches } from '../_shared/sidecar/customerMatch.ts';
import { evaluateExternalInvoiceAdvisory, type ExternalInvoiceFacts, type GatePolicy } from '../_shared/sidecar/advisory.ts';
import { buildParallelRunReport, matchInvoices, reconcilePayments, weekStartOf, type ExtInvoice, type ExtPayment, type ReviewItem, type VkInvoice } from '../_shared/sidecar/reconcile.ts';
import { qboCustomerToExternal, qboInvoiceToExternal, qboPaymentToExternal } from '../_shared/sidecar/qboToExternal.ts';
import type { SidecarEntityName } from '../_shared/sidecar/types.ts';
import { AuthError, RateLimitError, faultText, qboRequest } from '../_shared/quickbooks/sync-core.ts';
import { PULL_OVERLAP_MS, QBO_QUERY_PAGE, apiBaseFor, buildQueryRequest, buildTokenRequest, classifyResponse, decryptSecret, encryptSecret, parseQueryResponse, parseTokenResponse, qboTimestamp, type QboEntity, type RawRecord } from '../_shared/quickbooks/engine.ts';

type Admin = SupabaseClient;
type Row = Record<string, unknown>;

const MAX_RUNS_PER_HOUR = 120;
const MAX_ROWS_PER_RUN = 1_000_000;
const SOURCE_SYSTEMS = ['quickbooks', 'servicetitan', 'jobber', 'housecall_pro', 'other'] as const;
const CONNECTION_MODES = ['csv', 'xlsx', 'oauth_read', 'api_read'] as const;
const ENTITIES: readonly SidecarEntityName[] = ['invoices', 'payments', 'customers', 'jobs'];
const LOCK_MS = 6 * 60_000;
const QBO_BUDGET_MS = 100_000;
const PAGE = 1000;
const LOAD_CAP = 50_000;

const oneOf = <T extends string>(v: unknown, allowed: readonly T[]): T | null => (typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null);
const cleanLabel = (v: unknown): string | null => (typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 80 ? v.trim().replace(/\s+/g, ' ') : null);
const int = (v: unknown, max: number): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
const fail = (error: string, status = 400) => jsonRes({ error }, status);

async function loadSource(admin: Admin, owner: string, id: unknown): Promise<Row | null> {
  if (!isUuid(id)) return null;
  const { data } = await admin.from('external_sources').select('*').eq('id', id).eq('user_id', owner).maybeSingle();
  return (data as Row | null) ?? null;
}

/** Pages through a tenant-scoped table, capped so one request can never read an unbounded table. */
async function loadAll(admin: Admin, table: string, cols: string, owner: string, source: string, extra?: (q: any) => any): Promise<Row[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const out: Row[] = [];
  for (let from = 0; from < LOAD_CAP; from += PAGE) {
    let q = admin.from(table).select(cols).eq('user_id', owner).eq('external_source_id', source).order('id').range(from, from + PAGE - 1);
    if (extra) q = extra(q);
    const { data, error } = await q;
    if (error) throw new Error('load_failed');
    const rows = (data ?? []) as Row[];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

// ------------------------------------------------------------------ ingest core (shared by CSV batches and QBO pulls)
async function applyRows(admin: Admin, owner: string, source: Row, run: Row, entity: SidecarEntityName, input: unknown[]) {
  const v = validateBatch(entity, input);
  if (!v.ok) return { ok: false as const, code: v.code };
  const rowsRead = int(run.rows_read, MAX_ROWS_PER_RUN);
  if (rowsRead + input.length > MAX_ROWS_PER_RUN) return { ok: false as const, code: 'run_row_limit' };
  let applied = { inserted: 0, updated: 0, unchanged: 0 };
  if (v.rows.length > 0) {
    const rows = await toRpcRows(entity, v.rows);
    const { data, error } = await admin.rpc('sidecar_apply_batch', { p_owner: owner, p_source: source.id, p_run: run.id, p_entity: entity, p_rows: rows, p_commit: run.mode === 'commit' });
    if (error) {
      console.error('sidecar_apply_batch failed', error.code);
      return { ok: false as const, code: 'apply_failed' };
    }
    const d = (data ?? {}) as Row;
    applied = { inserted: Number(d.inserted ?? 0), updated: Number(d.updated ?? 0), unchanged: Number(d.unchanged ?? 0) };
  }
  await admin.from('sidecar_import_runs').update({ rows_read: rowsRead + input.length, rejected: int(run.rejected, MAX_ROWS_PER_RUN) + v.rejected.length }).eq('id', run.id).eq('user_id', owner);
  run.rows_read = rowsRead + input.length;
  run.rejected = int(run.rejected, MAX_ROWS_PER_RUN) + v.rejected.length;
  return { ok: true as const, accepted: v.rows.length, rejected: v.rejected, applied };
}

async function createRun(admin: Admin, a: AuthOk, source: Row, entity: SidecarEntityName, mode: 'dry_run' | 'commit', key: string): Promise<{ run: Row; reused: boolean } | null> {
  const { data, error } = await admin.from('sidecar_import_runs').insert({ user_id: a.ownerId, external_source_id: source.id, entity, mode, idempotency_key: key, created_by: a.actorId }).select('*').single();
  if (!error && data) return { run: data as Row, reused: false };
  if (error?.code === '23505') {
    const { data: existing } = await admin.from('sidecar_import_runs').select('*').eq('user_id', a.ownerId).eq('idempotency_key', key).maybeSingle();
    if (existing && (existing as Row).external_source_id === source.id) return { run: existing as Row, reused: true };
  }
  return null;
}

// ------------------------------------------------------------------ QuickBooks read path (no write-back)
async function runQboPull(admin: Admin, a: AuthOk, source: Row): Promise<Response> {
  const { data: conn } = await admin.from('qbo_connections').select('id, user_id, realm_id, environment, status').eq('id', source.qbo_connection_id as string).eq('user_id', a.ownerId).maybeSingle();
  const c = conn as Row | null;
  if (!c || c.status !== 'connected') return fail('qbo_not_connected', 409);
  // Same lock column the two-way sync uses, so the two can never rotate refresh tokens at the same time.
  const nowIso = new Date().toISOString();
  const { data: locked } = await admin.from('qbo_connections').update({ sync_locked_until: new Date(Date.now() + LOCK_MS).toISOString() }).eq('id', c.id as string).or(`sync_locked_until.is.null,sync_locked_until.lt.${nowIso}`).select('id');
  if (!locked || locked.length === 0) return fail('qbo_busy', 409);
  const started = Date.now();
  const startedIso = new Date(started).toISOString();
  const cursors: Record<string, { since: string | null; pos: number; startedAt: string | null }> = { ...((source.cursor as Record<string, { since: string | null; pos: number; startedAt: string | null }>) ?? {}) };
  const totals: Record<string, number> = { customers: 0, invoices: 0, payments: 0 };
  let done = true;
  try {
    const encKey = Deno.env.get('QBO_TOKEN_ENCRYPTION_KEY') ?? '';
    const { data: sec } = await admin.from('qbo_connection_secrets').select('access_token_enc, refresh_token_enc, expires_at').eq('connection_id', c.id as string).maybeSingle();
    if (!sec || !encKey) return fail('qbo_no_credentials', 409);
    const tok = { access: await decryptSecret((sec as Row).access_token_enc as string, encKey), refresh: await decryptSecret((sec as Row).refresh_token_enc as string, encKey) };
    // NOTE: mirrors qbo-sync-run's refreshAccess/persistTokens (Intuit rotates the refresh token; always persist the newest). Keep in sync.
    const refresh = async () => {
      const req = buildTokenRequest('refresh', { clientId: Deno.env.get('QBO_CLIENT_ID') ?? '', clientSecret: Deno.env.get('QBO_CLIENT_SECRET') ?? '', refreshToken: tok.refresh });
      const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: req.body });
      const j = (await res.json().catch(() => ({}))) as Row;
      if (res.status === 429) throw new RateLimitError('rate_limited');
      if (!res.ok) throw new AuthError('refresh_failed');
      const t = parseTokenResponse(j);
      tok.access = t.accessToken;
      if (t.refreshToken) tok.refresh = t.refreshToken;
      await admin.from('qbo_connection_secrets').update({ access_token_enc: await encryptSecret(tok.access, encKey), refresh_token_enc: await encryptSecret(tok.refresh, encKey), expires_at: t.expiresInSec ? new Date(Date.now() + t.expiresInSec * 1000).toISOString() : null, updated_at: new Date().toISOString() }).eq('connection_id', c.id as string);
    };
    const exp = (sec as Row).expires_at ? Date.parse((sec as Row).expires_at as string) : null;
    if (exp !== null && exp - Date.now() < 120_000) await refresh();
    const base = apiBaseFor(c.environment === 'sandbox' ? 'sandbox' : 'production');
    const deps = { fetch: (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => fetch(url, init), sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), getAccess: () => tok.access, refresh, base };

    for (const qEntity of ['customer', 'invoice', 'payment'] as const satisfies readonly QboEntity[]) {
      const entity: SidecarEntityName = qEntity === 'customer' ? 'customers' : qEntity === 'invoice' ? 'invoices' : 'payments';
      const cur = cursors[qEntity] ?? { since: null, pos: 0, startedAt: null };
      const sinceMs = cur.since ? Date.parse(cur.since) - PULL_OVERLAP_MS : null;
      let pos = cur.pos > 0 ? cur.pos + 1 : 1;
      const entityStarted = cur.startedAt ?? startedIso;
      const made = await createRun(admin, a, source, entity, 'commit', `qbo:${source.id}:${qEntity}:${started}`);
      if (!made) return fail('run_create_failed', 500);
      for (;;) {
        if (Date.now() - started > QBO_BUDGET_MS) {
          cursors[qEntity] = { since: cur.since, pos: pos - 1, startedAt: entityStarted };
          done = false;
          break;
        }
        const r = await qboRequest(deps, buildQueryRequest({ base, realm: c.realm_id as string, entity: qEntity, since: sinceMs ? qboTimestamp(sinceMs) : null, pos, pageSize: QBO_QUERY_PAGE }));
        if (classifyResponse(r.status, r.json).kind !== 'ok') throw new Error(`qbo_query_failed:${faultText(r).slice(0, 80)}`);
        const page = parseQueryResponse(qEntity, r.json, QBO_QUERY_PAGE);
        const rows: Row[] = [];
        for (const rec of page.records as RawRecord[]) {
          if (qEntity === 'invoice') {
            const m = qboInvoiceToExternal(rec);
            if (m.ok) rows.push({ ...m.value, rawPayload: rec });
          } else if (qEntity === 'payment') {
            for (const p of qboPaymentToExternal(rec)) rows.push({ ...p, rawPayload: rec });
          } else {
            const cu = qboCustomerToExternal(rec);
            if (cu) rows.push({ ...cu, rawPayload: rec });
          }
        }
        // chunk to the batch cap
        for (let i = 0; i < rows.length; i += MAX_BATCH_ROWS) {
          const res = await applyRows(admin, a.ownerId, source, made.run, entity, rows.slice(i, i + MAX_BATCH_ROWS));
          if (!res.ok) throw new Error(`apply:${res.code}`);
          totals[entity] = (totals[entity] ?? 0) + res.accepted;
        }
        pos += page.records.length;
        if (!page.more) {
          cursors[qEntity] = { since: entityStarted, pos: 0, startedAt: null };
          break;
        }
      }
      await admin.from('sidecar_import_runs').update({ status: done ? 'completed' : 'running', finished_at: done ? new Date().toISOString() : null }).eq('id', made.run.id).eq('user_id', a.ownerId);
      if (!done) break;
    }
    await admin.from('external_sources').update({ cursor: cursors, last_sync_at: new Date().toISOString(), last_error_code: null, status: 'active', updated_at: new Date().toISOString() }).eq('id', source.id as string).eq('user_id', a.ownerId);
    await audit(admin, a.ownerId, a.actorId, 'qbo_pull', String(source.id), { done, ...totals });
    return jsonRes({ done, totals });
  } catch (e) {
    const code = e instanceof AuthError ? 'qbo_auth_failed' : e instanceof RateLimitError ? 'qbo_rate_limited' : 'qbo_pull_failed';
    console.error('sidecar qbo_pull', code);
    await admin.from('external_sources').update({ last_error_code: code, status: code === 'qbo_auth_failed' ? 'error' : String(source.status), updated_at: new Date().toISOString() }).eq('id', source.id as string).eq('user_id', a.ownerId);
    return fail(code, code === 'qbo_rate_limited' ? 429 : 502);
  } finally {
    await admin.from('qbo_connections').update({ sync_locked_until: null }).eq('id', c.id as string);
  }
}

// ------------------------------------------------------------------ reconciliation, advisories, parallel report
async function loadVireekInvoices(admin: Admin, owner: string, from?: string, to?: string): Promise<(VkInvoice & { paidCents: number })[]> {
  const out: (VkInvoice & { paidCents: number })[] = [];
  for (let off = 0; off < LOAD_CAP; off += PAGE) {
    let q = admin.from('ar_invoices').select('id, invoice_number, total_cents, amount_paid_cents, issue_date, status').eq('user_id', owner).neq('status', 'void').order('id').range(off, off + PAGE - 1);
    if (from) q = q.gte('issue_date', from);
    if (to) q = q.lt('issue_date', to);
    const { data, error } = await q;
    if (error) throw new Error('load_failed');
    const rows = (data ?? []) as Row[];
    for (const r of rows) out.push({ id: String(r.id), invoiceNumber: (r.invoice_number as string | null) ?? null, totalCents: Number(r.total_cents), issuedOn: (r.issue_date as string | null) ?? null, paidCents: Number(r.amount_paid_cents ?? 0) });
    if (rows.length < PAGE) break;
  }
  return out;
}
const toExt = (r: Row): ExtInvoice => ({ externalId: String(r.id), invoiceNumber: (r.invoice_number as string | null) ?? null, totalCents: Number(r.total_cents), status: String(r.status) as ExtInvoice['status'], issuedOn: (r.issued_on as string | null) ?? null });

async function upsertItems(admin: Admin, owner: string, source: string, items: ReviewItem[]): Promise<number> {
  if (items.length > 0) {
    for (let i = 0; i < items.length; i += 200) {
      const chunk = items.slice(i, i + 200).map((it) => ({ user_id: owner, external_source_id: source, kind: it.kind, key: it.key, severity: it.severity, details: it.details }));
      await admin.from('sidecar_recon_items').upsert(chunk, { onConflict: 'user_id,external_source_id,key', ignoreDuplicates: true });
    }
  }
  // anything open that this run no longer reports has fixed itself: close it with a machine note
  const current = new Set(items.map((i) => i.key));
  const { data: open } = await admin.from('sidecar_recon_items').select('id, key').eq('user_id', owner).eq('external_source_id', source).eq('status', 'open').limit(5000);
  const stale = ((open ?? []) as Row[]).filter((r) => !current.has(String(r.key))).map((r) => String(r.id));
  for (let i = 0; i < stale.length; i += 200) {
    await admin.from('sidecar_recon_items').update({ status: 'resolved', resolution_note: 'auto: no longer detected', resolved_at: new Date().toISOString(), updated_at: new Date().toISOString() }).in('id', stale.slice(i, i + 200)).eq('user_id', owner);
  }
  return stale.length;
}

async function runReconciliation(admin: Admin, a: AuthOk, source: Row): Promise<Response> {
  const owner = a.ownerId;
  const sid = String(source.id);
  const extRows = await loadAll(admin, 'external_invoices', 'id, invoice_number, total_cents, status, issued_on, vireek_invoice_id', owner, sid);
  const external = extRows.map(toExt);
  const vireek = await loadVireekInvoices(admin, owner);
  const match = matchInvoices(external, vireek);
  const confirmed = new Map<string, string>();
  for (const r of extRows) if (typeof r.vireek_invoice_id === 'string') confirmed.set(String(r.id), r.vireek_invoice_id);
  for (const [extId, vkId] of match.links) {
    if (confirmed.get(extId) !== vkId) {
      const { data: ok } = await admin.rpc('sidecar_link_invoice', { p_owner: owner, p_ext_invoice: extId, p_vireek_invoice: vkId });
      if (ok === true) confirmed.set(extId, vkId);
    }
  }
  const payRows = await loadAll(admin, 'external_payments', 'id, invoice_id, amount_cents, method, paid_on, reference, applied_at', owner, sid);
  const payments: ExtPayment[] = payRows.map((p) => ({ externalId: String(p.id), invoiceExternalId: (p.invoice_id as string | null) ?? null, amountCents: Number(p.amount_cents), paidOn: (p.paid_on as string | null) ?? null, reference: (p.reference as string | null) ?? null }));
  const applied = new Set(payRows.filter((p) => p.applied_at).map((p) => String(p.id)));
  const rec = reconcilePayments({ payments, invoices: external, confirmedLinks: confirmed, appliedPaymentIds: applied });
  const items: ReviewItem[] = [...match.items, ...rec.items];

  const autoApply = (source.config as Row | null)?.auto_apply_payments !== false;
  const vkById = new Map(vireek.map((v) => [v.id, v]));
  const methodOf = new Map(payRows.map((p) => [String(p.id), String(p.method)]));
  let appliedCount = 0;
  let blocked = 0;
  if (autoApply) {
    for (const act of rec.actions) {
      if (act.kind !== 'record_payment') continue;
      const vk = vkById.get(act.vireekInvoiceId);
      if (!vk || act.amountCents <= 0 || act.amountCents > vk.totalCents - vk.paidCents) {
        blocked++;
        items.push({ kind: 'overpayment', key: `overpayment|apply|${act.paymentExternalId}`, severity: 'high', details: { paymentId: act.paymentExternalId, invoiceId: act.vireekInvoiceId, amountCents: act.amountCents } });
        continue;
      }
      const { data: claimed } = await admin.rpc('sidecar_mark_payment_applied', { p_owner: owner, p_payment: act.paymentExternalId, p_applied: true });
      if (claimed !== true) continue; // someone else applied it
      const m = methodOf.get(act.paymentExternalId);
      const { data: payId, error } = await admin.rpc('qbo_record_ar_payment', { p_owner: owner, p_invoice_id: act.vireekInvoiceId, p_amount_cents: act.amountCents, p_method: m === 'bank_transfer' ? 'ach' : m ?? 'other', p_date: act.paidOn, p_deposit_account_id: null });
      if (error || !payId) {
        await admin.rpc('sidecar_mark_payment_applied', { p_owner: owner, p_payment: act.paymentExternalId, p_applied: false });
        blocked++;
        console.error('sidecar apply payment failed', error?.code);
        continue;
      }
      vk.paidCents += act.amountCents;
      appliedCount++;
    }
  }
  const resolved = await upsertItems(admin, owner, sid, items);
  await audit(admin, owner, a.actorId, 'reconciliation_run', sid, { linked: match.links.size, applied: appliedCount, blocked, items: items.length, autoResolved: resolved });
  return jsonRes({ linked: match.links.size, applied: appliedCount, blocked, reviewItems: items.length, autoResolved: resolved });
}

async function runAdvisories(admin: Admin, a: AuthOk, source: Row): Promise<Response> {
  const owner = a.ownerId;
  const sid = String(source.id);
  const p = ((source.config as Row | null)?.advisory_policy ?? {}) as Row;
  const policy: GatePolicy = { requirePo: p.requirePo === true, requireCompletionProof: p.requireCompletionProof === true };
  const rows = await loadAll(admin, 'external_invoices', 'id, total_cents, status, po_number', owner, sid);
  const billedByPo = new Map<string, number>();
  for (const r of rows) if (r.po_number && r.status !== 'void' && r.status !== 'draft') billedByPo.set(String(r.po_number), (billedByPo.get(String(r.po_number)) ?? 0) + Number(r.total_cents));
  const out: Row[] = [];
  for (const r of rows) {
    const st = String(r.status);
    if (st === 'paid' || st === 'void') continue;
    const total = Number(r.total_cents);
    const po = (r.po_number as string | null) ?? null;
    const own = po && st !== 'draft' ? total : 0;
    const facts: ExternalInvoiceFacts = { totalCents: total, status: st as ExternalInvoiceFacts['status'], poNumber: po, approvalStatus: null, hasCompletionProof: null, notToExceedCents: null, otherInvoicedCents: po ? (billedByPo.get(po) ?? 0) - own : 0 };
    const res = evaluateExternalInvoiceAdvisory(facts, policy);
    out.push({ external_invoice_id: r.id, user_id: owner, phase: res.phase, likely_rejected: res.likelyRejected, findings: res.findings, checklist: res.checklist, evaluated_at: new Date().toISOString() });
  }
  for (let i = 0; i < out.length; i += 200) await admin.from('sidecar_advisories').upsert(out.slice(i, i + 200), { onConflict: 'external_invoice_id' });
  const likely = out.filter((o) => o.likely_rejected === true).length;
  await audit(admin, owner, a.actorId, 'advisories_run', sid, { evaluated: out.length, likelyRejected: likely });
  return jsonRes({ evaluated: out.length, likelyRejected: likely, mode: 'advisory' });
}

async function runParallelReport(admin: Admin, a: AuthOk, source: Row, weekInput: unknown): Promise<Response> {
  const iso = typeof weekInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(weekInput) ? weekInput : new Date().toISOString().slice(0, 10);
  const weekStart = weekStartOf(iso);
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 7);
  const sid = String(source.id);
  const ext = (await loadAll(admin, 'external_invoices', 'id, invoice_number, total_cents, status, issued_on', a.ownerId, sid, (q) => q.gte('issued_on', weekStart).lt('issued_on', end.toISOString().slice(0, 10)))).map(toExt);
  const vk = await loadVireekInvoices(admin, a.ownerId, weekStart, end.toISOString().slice(0, 10));
  const { count } = await admin.from('sidecar_recon_items').select('id', { count: 'exact', head: true }).eq('user_id', a.ownerId).eq('external_source_id', sid).eq('status', 'open');
  const report = buildParallelRunReport({ weekStart, external: ext, vireek: vk, openReviewItems: count ?? 0 });
  await admin.from('sidecar_parallel_reports').upsert({ user_id: a.ownerId, external_source_id: sid, week_start: weekStart, verdict: report.verdict, report }, { onConflict: 'user_id,external_source_id,week_start' });
  await audit(admin, a.ownerId, a.actorId, 'parallel_report', sid, { weekStart, verdict: report.verdict });
  return jsonRes({ report });
}

// ------------------------------------------------------------------ revoke (QuickBooks)
async function revokeQbo(admin: Admin, owner: string, connectionId: string): Promise<boolean> {
  const encKey = Deno.env.get('QBO_TOKEN_ENCRYPTION_KEY') ?? '';
  const { data: sec } = await admin.from('qbo_connection_secrets').select('refresh_token_enc').eq('connection_id', connectionId).maybeSingle();
  const { data: conn } = await admin.from('qbo_connections').select('id').eq('id', connectionId).eq('user_id', owner).maybeSingle();
  if (!sec || !conn || !encKey) return false;
  try {
    const refreshToken = await decryptSecret((sec as Row).refresh_token_enc as string, encKey);
    const { QBO_REVOKE_URL } = await import('../_shared/quickbooks/engine.ts');
    const basic = btoa(`${Deno.env.get('QBO_CLIENT_ID') ?? ''}:${Deno.env.get('QBO_CLIENT_SECRET') ?? ''}`);
    const res = await fetch(QBO_REVOKE_URL, { method: 'POST', headers: { Authorization: `Basic ${basic}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ token: refreshToken }) });
    return res.ok;
  } catch {
    return false; // never log the token or the response
  }
}

// ------------------------------------------------------------------ router
Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('method_not_allowed', 405);
  const parsed = await readJsonBody(req);
  if (!parsed.ok) return parsed.res;
  const body = parsed.body;
  const action = typeof body.action === 'string' ? body.action : '';
  const a = await authorizeSidecar(req, action === 'qbo_pull' ? 'qbo' : 'import');
  if (!a.ok) return a.res;
  const { admin, ownerId } = a;

  try {
    if (action === 'create_source') {
      const system = oneOf(body.source_system, SOURCE_SYSTEMS);
      const mode = oneOf(body.connection_mode, CONNECTION_MODES);
      const label = cleanLabel(body.label);
      const retention = body.retention_days === undefined || body.retention_days === null ? null : int(body.retention_days, 3650) || null;
      if (!system || !mode || !label) return fail('invalid_input');
      if (mode === 'oauth_read' && system !== 'quickbooks') return fail('invalid_mode_for_system');
      if (system === 'quickbooks' && mode !== 'oauth_read') return fail('invalid_mode_for_system');
      // ServiceTitan / Jobber / Housecall Pro APIs are implemented against recorded fixtures only (not live-verified): not offered.
      if (mode === 'api_read') return fail('vendor_api_not_available', 409);
      let qboConnectionId: string | null = null;
      if (mode === 'oauth_read') {
        const { data: c } = await admin.from('qbo_connections').select('id, status').eq('user_id', ownerId).eq('status', 'connected').maybeSingle();
        if (!c) return fail('qbo_not_connected', 409);
        qboConnectionId = String((c as Row).id);
      }
      const { data, error } = await admin.from('external_sources').insert({ user_id: ownerId, source_system: system, label, connection_mode: mode, qbo_connection_id: qboConnectionId, retention_days: retention, created_by: a.actorId }).select('id').single();
      if (error) return error.code === '23505' ? fail('source_exists', 409) : fail('create_failed', 500);
      await audit(admin, ownerId, a.actorId, 'source_created', String((data as Row).id), { system, mode });
      return jsonRes({ id: (data as Row).id });
    }

    if (action === 'update_source_settings') {
      const source = await loadSource(admin, ownerId, body.source_id);
      if (!source || source.status === 'disconnected') return fail('source_not_found', 404);
      const cfg = { ...((source.config as Row) ?? {}) };
      if (typeof body.auto_apply_payments === 'boolean') cfg.auto_apply_payments = body.auto_apply_payments;
      if (typeof body.require_po === 'boolean' || typeof body.require_completion_proof === 'boolean') {
        const cur = ((cfg.advisory_policy as Row) ?? {}) as Row;
        cfg.advisory_policy = { requirePo: typeof body.require_po === 'boolean' ? body.require_po : cur.requirePo === true, requireCompletionProof: typeof body.require_completion_proof === 'boolean' ? body.require_completion_proof : cur.requireCompletionProof === true };
      }
      const retention = body.retention_days === null ? null : typeof body.retention_days === 'number' ? int(body.retention_days, 3650) || null : (source.retention_days as number | null);
      const { error } = await admin.from('external_sources').update({ config: cfg, retention_days: retention, updated_at: new Date().toISOString() }).eq('id', source.id as string).eq('user_id', ownerId);
      if (error) return fail('update_failed', 500);
      await audit(admin, ownerId, a.actorId, 'source_settings_changed', String(source.id), { keys: Object.keys(body).filter((k) => k !== 'action' && k !== 'source_id') });
      return jsonRes({ ok: true });
    }

    if (action === 'start_run') {
      const source = await loadSource(admin, ownerId, body.source_id);
      const entity = oneOf(body.entity, ENTITIES);
      const mode = oneOf(body.mode, ['dry_run', 'commit'] as const);
      const key = typeof body.idempotency_key === 'string' && /^[A-Za-z0-9_.:-]{8,80}$/.test(body.idempotency_key) ? body.idempotency_key : null;
      if (!source || source.status !== 'active') return fail('source_not_found', 404);
      if (!entity || !mode || !key) return fail('invalid_input');
      if (source.connection_mode !== 'csv' && source.connection_mode !== 'xlsx') return fail('not_a_file_source', 409);
      const since = new Date(Date.now() - 3600_000).toISOString();
      const { count } = await admin.from('sidecar_import_runs').select('id', { count: 'exact', head: true }).eq('user_id', ownerId).gte('started_at', since);
      if ((count ?? 0) >= MAX_RUNS_PER_HOUR) return fail('rate_limited', 429);
      const made = await createRun(admin, a, source, entity, mode, key);
      if (!made) return fail('run_create_failed', 500);
      if (!made.reused) await audit(admin, ownerId, a.actorId, 'import_started', String(made.run.id), { entity, mode, sourceId: source.id });
      return jsonRes({ run_id: made.run.id, reused: made.reused, status: made.run.status });
    }

    if (action === 'ingest_batch') {
      if (!isUuid(body.run_id)) return fail('invalid_input');
      const { data: run } = await admin.from('sidecar_import_runs').select('*').eq('id', body.run_id).eq('user_id', ownerId).maybeSingle();
      const r = run as Row | null;
      if (!r || r.status !== 'running') return fail('run_not_found', 404);
      const source = await loadSource(admin, ownerId, r.external_source_id);
      if (!source || source.status !== 'active') return fail('source_not_found', 404);
      if (!Array.isArray(body.rows)) return fail('not_array');
      const res = await applyRows(admin, ownerId, source, r, r.entity as SidecarEntityName, body.rows);
      if (!res.ok) return fail(res.code, res.code === 'apply_failed' ? 500 : 400);
      return jsonRes({ accepted: res.accepted, rejected: res.rejected, applied: res.applied });
    }

    if (action === 'finish_run') {
      if (!isUuid(body.run_id)) return fail('invalid_input');
      const status = oneOf(body.status, ['completed', 'failed', 'cancelled'] as const);
      if (!status) return fail('invalid_input');
      const byCode: Record<string, number> = {};
      if (body.by_code && typeof body.by_code === 'object' && !Array.isArray(body.by_code)) {
        for (const [k, v] of Object.entries(body.by_code as Row).slice(0, 40)) if (/^[a-z_]{1,40}$/.test(k)) byCode[k] = int(v, 10_000_000);
      }
      const errorCode = typeof body.error_code === 'string' && /^[a-z_]{1,60}$/.test(body.error_code) ? body.error_code : null;
      const { data: upd, error } = await admin.from('sidecar_import_runs').update({ status, finished_at: new Date().toISOString(), duplicates: int(body.duplicates, MAX_ROWS_PER_RUN), warnings: int(body.warnings, MAX_ROWS_PER_RUN), rejected: int(body.rejected, MAX_ROWS_PER_RUN), by_code: byCode, error_code: errorCode }).eq('id', body.run_id).eq('user_id', ownerId).eq('status', 'running').select('id, entity, mode, rows_read, inserted, updated, unchanged');
      if (error || !upd || upd.length === 0) return fail('run_not_found', 404);
      const u = upd[0] as Row;
      await audit(admin, ownerId, a.actorId, 'import_finished', String(u.id), { status, entity: u.entity, mode: u.mode, rows: u.rows_read, inserted: u.inserted, updated: u.updated, unchanged: u.unchanged });
      return jsonRes({ ok: true });
    }

    if (action === 'qbo_pull') {
      const source = await loadSource(admin, ownerId, body.source_id);
      if (!source || source.status === 'disconnected') return fail('source_not_found', 404);
      if (source.connection_mode !== 'oauth_read' || source.source_system !== 'quickbooks' || typeof source.qbo_connection_id !== 'string') return fail('not_a_quickbooks_source', 409);
      return await runQboPull(admin, a, source);
    }

    if (action === 'suggest_matches') {
      const source = await loadSource(admin, ownerId, body.source_id);
      if (!source || source.status !== 'active') return fail('source_not_found', 404);
      const ext = await loadAll(admin, 'external_customers', 'id, name, email, phone', ownerId, String(source.id));
      const vk: Row[] = [];
      for (let off = 0; off < LOAD_CAP; off += PAGE) {
        const { data } = await admin.from('customers').select('id, name, email, phone').eq('user_id', ownerId).order('id').range(off, off + PAGE - 1);
        const rows = (data ?? []) as Row[];
        vk.push(...rows);
        if (rows.length < PAGE) break;
      }
      const index = buildMatchIndex(vk.map((c) => ({ id: String(c.id), name: (c.name as string | null) ?? null, email: (c.email as string | null) ?? null, phone: (c.phone as string | null) ?? null })));
      const out: Row[] = [];
      for (const e of ext) {
        for (const s of suggestMatches({ id: String(e.id), name: (e.name as string | null) ?? null, email: (e.email as string | null) ?? null, phone: (e.phone as string | null) ?? null }, index)) {
          out.push({ user_id: ownerId, external_customer_id: e.id, customer_id: s.customerId, status: 'suggested', score: s.score, reasons: s.reasons });
        }
      }
      for (let i = 0; i < out.length; i += 200) await admin.from('external_customer_matches').upsert(out.slice(i, i + 200), { onConflict: 'external_customer_id,customer_id', ignoreDuplicates: true });
      await audit(admin, ownerId, a.actorId, 'matches_suggested', String(source.id), { suggestions: out.length });
      return jsonRes({ suggestions: out.length });
    }

    if (action === 'decide_match') {
      const decision = oneOf(body.decision, ['confirm', 'reject'] as const);
      if (!isUuid(body.match_id) || !decision) return fail('invalid_input');
      const { data: m } = await admin.from('external_customer_matches').select('id, status').eq('id', body.match_id).eq('user_id', ownerId).maybeSingle();
      if (!m) return fail('match_not_found', 404);
      const { error } = await admin.from('external_customer_matches').update({ status: decision === 'confirm' ? 'confirmed' : 'rejected', decided_by: a.actorId, decided_at: new Date().toISOString() }).eq('id', body.match_id).eq('user_id', ownerId);
      if (error) return error.code === '23505' ? fail('already_confirmed_for_customer', 409) : fail('update_failed', 500);
      await audit(admin, ownerId, a.actorId, decision === 'confirm' ? 'match_confirmed' : 'match_rejected', String(body.match_id), {});
      return jsonRes({ ok: true });
    }

    if (action === 'run_reconciliation' || action === 'run_advisories' || action === 'run_parallel_report') {
      const source = await loadSource(admin, ownerId, body.source_id);
      if (!source || source.status !== 'active') return fail('source_not_found', 404);
      if (action === 'run_reconciliation') return await runReconciliation(admin, a, source);
      if (action === 'run_advisories') return await runAdvisories(admin, a, source);
      return await runParallelReport(admin, a, source, body.week_start);
    }

    if (action === 'resolve_item') {
      const status = oneOf(body.status, ['resolved', 'dismissed'] as const);
      const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) : null;
      if (!isUuid(body.item_id) || !status) return fail('invalid_input');
      const { data, error } = await admin.from('sidecar_recon_items').update({ status, resolution_note: note || null, resolved_by: a.actorId, resolved_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', body.item_id).eq('user_id', ownerId).eq('status', 'open').select('id');
      if (error || !data || data.length === 0) return fail('item_not_found', 404);
      await audit(admin, ownerId, a.actorId, 'review_item_' + status, String(body.item_id), {});
      return jsonRes({ ok: true });
    }

    if (action === 'disconnect_source') {
      const source = await loadSource(admin, ownerId, body.source_id);
      if (!source) return fail('source_not_found', 404);
      if (body.confirm !== 'DISCONNECT') return fail('confirmation_required');
      const purge = body.purge === true;
      const revoke = body.revoke_tokens === true && typeof source.qbo_connection_id === 'string';
      // audit FIRST: a destructive action must never run unaudited
      if (!(await audit(admin, ownerId, a.actorId, 'source_disconnect_requested', String(source.id), { purge, revoke }))) return fail('audit_unavailable', 503);
      let revoked: boolean | null = null;
      if (revoke) revoked = await revokeQbo(admin, ownerId, String(source.qbo_connection_id));
      const { data, error } = await admin.rpc('sidecar_disconnect_source', { p_owner: ownerId, p_source: source.id, p_purge: purge });
      if (error) {
        console.error('sidecar_disconnect_source failed', error.code);
        return fail('disconnect_failed', 500);
      }
      await audit(admin, ownerId, a.actorId, 'source_disconnected', String(source.id), { purge, revoked, ...((data ?? {}) as Row) });
      return jsonRes({ ok: true, revoked, result: data });
    }

    return fail('unknown_action', 400);
  } catch (e) {
    console.error('sidecar-api error', action, e instanceof Error ? e.message.slice(0, 120) : 'unknown');
    return fail('internal_error', 500);
  }
});
