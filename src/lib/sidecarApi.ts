// src/lib/sidecarApi.ts — typed access to the Sidecar edge functions and (RLS-protected) tables.
import { supabase } from '@/lib/supabase';

export class SidecarApiError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'SidecarApiError';
    this.code = code;
  }
}

async function codeOf(error: unknown): Promise<string> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (typeof Response !== 'undefined' && ctx instanceof Response) {
    try {
      const j = (await ctx.clone().json()) as { error?: unknown };
      if (typeof j.error === 'string') return j.error;
    } catch {
      /* fall through */
    }
  }
  return 'unknown';
}

async function call<T>(fn: 'sidecar-api' | 'sidecar-full-export', body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) throw new SidecarApiError(await codeOf(error));
  return data as T;
}
const api = <T>(action: string, body: Record<string, unknown> = {}) => call<T>('sidecar-api', { action, ...body });

export type SourceSystem = 'quickbooks' | 'servicetitan' | 'jobber' | 'housecall_pro' | 'other';
export type ConnectionMode = 'csv' | 'xlsx' | 'oauth_read' | 'api_read';
export interface ExternalSource {
  id: string;
  source_system: SourceSystem;
  label: string;
  connection_mode: ConnectionMode;
  status: 'active' | 'paused' | 'error' | 'disconnected';
  config: { auto_apply_payments?: boolean; advisory_policy?: { requirePo?: boolean; requireCompletionProof?: boolean } };
  retention_days: number | null;
  last_sync_at: string | null;
  last_error_code: string | null;
}
export interface ReviewItemRow {
  id: string;
  external_source_id: string;
  kind: string;
  severity: 'high' | 'medium' | 'low';
  status: 'open' | 'resolved' | 'dismissed';
  details: Record<string, string | number | null>;
  created_at: string;
}
export interface AdvisoryRow {
  external_invoice_id: string;
  phase: 'before_send' | 'after_send';
  likely_rejected: boolean;
  findings: { code: string; level: 'likely_rejection' | 'caution'; message: string }[];
  checklist: { code: string; state: 'ok' | 'missing' | 'unverifiable' }[];
  invoice?: { invoice_number: string | null; total_cents: number } | null;
}
export interface ParallelReportRow {
  id: string;
  week_start: string;
  verdict: 'in_sync' | 'minor_drift' | 'investigate';
  report: {
    external: { count: number; totalCents: number };
    vireek: { count: number; totalCents: number };
    matched: number;
    unmatchedExternal: number;
    unmatchedVireek: number;
    amountMismatches: number;
    totalDeltaCents: number;
    openReviewItems: number;
  };
}
export interface MatchRow {
  id: string;
  score: number;
  reasons: string[];
  external: { name: string; email: string | null; phone: string | null } | null;
  customer: { name: string | null; email: string | null; phone: string | null } | null;
}
export interface ExportJobRow {
  id: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  file_size_bytes: number | null;
  error_message: string | null;
  truncated: boolean | null;
  created_at: string;
  expires_at: string | null;
}

const must = <T>(r: { data: T | null; error: unknown }): T => {
  if (r.error || r.data === null) throw new SidecarApiError('load_failed');
  return r.data;
};

export async function fetchSidecarEnabled(): Promise<boolean> {
  const { data, error } = await supabase.rpc('sidecar_enabled');
  if (error) throw new SidecarApiError('load_failed');
  return data === true;
}
export const fetchSources = async (): Promise<ExternalSource[]> =>
  must(await supabase.from('external_sources').select('id, source_system, label, connection_mode, status, config, retention_days, last_sync_at, last_error_code').order('created_at')) as ExternalSource[];
export const fetchReviewItems = async (sourceId: string): Promise<ReviewItemRow[]> =>
  must(await supabase.from('sidecar_recon_items').select('id, external_source_id, kind, severity, status, details, created_at').eq('external_source_id', sourceId).eq('status', 'open').order('created_at', { ascending: false }).limit(200)) as ReviewItemRow[];
export async function fetchAdvisories(sourceId: string): Promise<AdvisoryRow[]> {
  const rows = must(await supabase.from('sidecar_advisories').select('external_invoice_id, phase, likely_rejected, findings, checklist, external_invoices!inner(invoice_number, total_cents, external_source_id)').eq('external_invoices.external_source_id', sourceId).order('likely_rejected', { ascending: false }).limit(200)) as unknown as (Omit<AdvisoryRow, 'invoice'> & { external_invoices: { invoice_number: string | null; total_cents: number } })[];
  return rows.map(({ external_invoices, ...r }) => ({ ...r, invoice: external_invoices }));
}
export const fetchReports = async (sourceId: string): Promise<ParallelReportRow[]> =>
  must(await supabase.from('sidecar_parallel_reports').select('id, week_start, verdict, report').eq('external_source_id', sourceId).order('week_start', { ascending: false }).limit(12)) as ParallelReportRow[];
export async function fetchSuggestedMatches(sourceId: string): Promise<MatchRow[]> {
  const rows = must(await supabase.from('external_customer_matches').select('id, score, reasons, external_customers!inner(name, email, phone, external_source_id), customers(name, email, phone)').eq('status', 'suggested').eq('external_customers.external_source_id', sourceId).order('score', { ascending: false }).limit(100)) as unknown as { id: string; score: number; reasons: string[]; external_customers: MatchRow['external']; customers: MatchRow['customer'] }[];
  return rows.map((r) => ({ id: r.id, score: Number(r.score), reasons: r.reasons, external: r.external_customers, customer: r.customers }));
}
export const fetchExportJobs = async (): Promise<ExportJobRow[]> =>
  must(await supabase.from('export_jobs').select('id, status, file_size_bytes, error_message, truncated, created_at, expires_at').eq('dataset', 'full_account').order('created_at', { ascending: false }).limit(5)) as ExportJobRow[];

export const createSource = (b: { source_system: SourceSystem; label: string; connection_mode: ConnectionMode; retention_days?: number | null }) => api<{ id: string }>('create_source', b);
export const updateSourceSettings = (b: { source_id: string; auto_apply_payments?: boolean; require_po?: boolean; require_completion_proof?: boolean; retention_days?: number | null }) => api<{ ok: true }>('update_source_settings', b);
export const startRun = (b: { source_id: string; entity: string; mode: 'dry_run' | 'commit'; idempotency_key: string }) => api<{ run_id: string; reused: boolean }>('start_run', b);
export const ingestBatch = (run_id: string, rows: Record<string, unknown>[]) => api<{ accepted: number; rejected: { index: number; code: string }[] }>('ingest_batch', { run_id, rows });
export const finishRun = (b: { run_id: string; status: 'completed' | 'failed' | 'cancelled'; duplicates: number; rejected: number; warnings: number; by_code: Record<string, number>; error_code?: string }) => api<{ ok: true }>('finish_run', b);
export const qboPull = (source_id: string) => api<{ done: boolean; totals: Record<string, number> }>('qbo_pull', { source_id });
export const suggestMatches = (source_id: string) => api<{ suggestions: number }>('suggest_matches', { source_id });
export const decideMatch = (match_id: string, decision: 'confirm' | 'reject') => api<{ ok: true }>('decide_match', { match_id, decision });
export const runReconciliation = (source_id: string) => api<{ linked: number; applied: number; blocked: number; reviewItems: number }>('run_reconciliation', { source_id });
export const runAdvisories = (source_id: string) => api<{ evaluated: number; likelyRejected: number }>('run_advisories', { source_id });
export const runParallelReport = (source_id: string, week_start?: string) => api<{ report: ParallelReportRow['report'] }>('run_parallel_report', { source_id, week_start });
export const resolveItem = (item_id: string, status: 'resolved' | 'dismissed', note?: string) => api<{ ok: true }>('resolve_item', { item_id, status, note });
export const disconnectSource = (b: { source_id: string; purge: boolean; revoke_tokens: boolean }) => api<{ ok: true; revoked: boolean | null }>('disconnect_source', { ...b, confirm: 'DISCONNECT' });
export const startFullExport = () => call<{ job_id: string }>('sidecar-full-export', { action: 'start' });
export const getExportLink = (job_id: string) => call<{ url: string }>('sidecar-full-export', { action: 'download', job_id });
