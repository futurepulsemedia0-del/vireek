import { supabase } from '@/lib/supabase';
import type { ActionSuggestion } from './types';

export type BucketKey = '0-15' | '16-30' | '31-45' | '46-60' | '61-90' | '90+';

export interface CcSettings { user_id: string; enabled: boolean; timezone: string; digest_enabled: boolean; digest_lang: 'en' | 'fa' }
export interface CcSummary { open_count: number; open_balance_cents: number; cash_at_risk_cents: number; invoiced_window_cents: number; dso_days: number | null; window_days: number }
export interface AgingRow { bucket: BucketKey; invoice_count: number; balance_cents: number }
export interface WorkflowMetrics {
  decided_count: number; first_pass_rate: number | null; median_days_to_approval: number | null; approval_sample: number;
  median_days_to_cash: number | null; cash_sample: number; missing_evidence_pct: number | null; missing_evidence_sample: number;
}
export interface RejectionRow { reason: string; invoice_count: number; balance_cents: number }
export interface CustomerRow { payer_key: string; customer_name: string; open_count: number; open_balance_cents: number; cash_at_risk_cents: number }
export interface PayerRow { payer_key: string; sample: number; median_days: number | null; p80_days: number | null; confidence: 'low' | 'medium' | 'high' | null; hidden_reason: 'insufficient_sample' | null }
export interface QueueRow {
  invoice_id: string; invoice_number: string | null; customer_name: string; balance_cents: number; age_days: number;
  action: ActionSuggestion['action']; priority: number; reason_code: string; rejection_reason: string | null;
}
export interface InvoiceListRow {
  invoice_id: string; invoice_number: string | null; customer_name: string; payer_key: string; sent_date: string; due_date: string | null;
  total_cents: number; paid_cents: number; refunded_cents: number; balance_cents: number; age_days: number; bucket: BucketKey;
  ap_state: string | null; rejection_reason: string | null; total_rows: number;
}
export interface QualityRow {
  countable_invoices: number; open_without_due_date: number; without_customer_link: number;
  marked_paid_with_balance: number; open_status_zero_balance: number; overpaid_invoices: number;
}
export interface BaselineMetrics {
  dso_days: number | null; open_balance_cents: number; cash_at_risk_cents: number; first_pass_rate: number | null;
  median_days_to_approval: number | null; median_days_to_cash: number | null; missing_evidence_pct: number | null; open_count: number;
}
export interface BaselineRow {
  id: string; version: number; window_start: string; window_end: string; timezone: string; trigger_source: 'manual' | 'pilot_start';
  note: string | null; metrics: BaselineMetrics; sha256: string; created_at: string;
}
export interface SavedView { id: string; name: string; filters: DrillFilters; created_at: string }
export interface DrillFilters { bucket?: BucketKey; payerKey?: string; atRiskOnly?: boolean }
export interface DigestRecipient { id: string; email: string; unsubscribed_at: string | null }

const BIGINT_FIELDS = new Set(['open_count', 'open_balance_cents', 'cash_at_risk_cents', 'invoiced_window_cents', 'invoice_count', 'balance_cents',
  'total_cents', 'paid_cents', 'refunded_cents', 'age_days', 'priority', 'total_rows', 'sample', 'decided_count', 'approval_sample', 'cash_sample',
  'missing_evidence_sample', 'countable_invoices', 'open_without_due_date', 'without_customer_link', 'marked_paid_with_balance',
  'open_status_zero_balance', 'overpaid_invoices', 'window_days']);
const NUMERIC_FIELDS = new Set(['dso_days', 'first_pass_rate', 'median_days_to_approval', 'median_days_to_cash', 'missing_evidence_pct', 'median_days', 'p80_days']);

/** PostgREST may return bigint/numeric as strings; coerce known numeric columns, keep null. */
export function normalizeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = (BIGINT_FIELDS.has(k) || NUMERIC_FIELDS.has(k)) && v !== null && v !== undefined ? Number(v) : v;
  }
  return out as T;
}

async function rpcRows<T>(fn: string, args: Record<string, unknown> = {}): Promise<T[]> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => normalizeRow<T>(r));
}

export const fetchAccess = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('cc_access_ok');
  if (error) throw error;
  return data === true;
};
export const fetchIsOwner = async (): Promise<boolean> => {
  const { data, error } = await supabase.rpc('cc_is_owner');
  if (error) throw error;
  return data === true;
};
export async function fetchSettings(): Promise<CcSettings | null> {
  const { data, error } = await supabase.from('cc_settings').select('user_id, enabled, timezone, digest_enabled, digest_lang').maybeSingle();
  if (error) throw error;
  return (data as CcSettings | null) ?? null;
}
export async function saveSettings(enabled: boolean, timezone: string): Promise<void> {
  const { error } = await supabase.rpc('cc_set_settings', { p_enabled: enabled, p_timezone: timezone });
  if (error) throw error;
}

export const fetchSummary = async (): Promise<CcSummary> => (await rpcRows<CcSummary>('cc_summary'))[0] ?? { open_count: 0, open_balance_cents: 0, cash_at_risk_cents: 0, invoiced_window_cents: 0, dso_days: null, window_days: 90 };
export const fetchAging = (): Promise<AgingRow[]> => rpcRows<AgingRow>('cc_aging');
export const fetchWorkflow = async (): Promise<WorkflowMetrics | null> => (await rpcRows<WorkflowMetrics>('cc_workflow_metrics'))[0] ?? null;
export const fetchRejections = (): Promise<RejectionRow[]> => rpcRows<RejectionRow>('cc_rejection_reasons');
export const fetchCustomers = (): Promise<CustomerRow[]> => rpcRows<CustomerRow>('cc_breakdown_by_customer', { p_limit: 50 });
export const fetchPayers = (): Promise<PayerRow[]> => rpcRows<PayerRow>('cc_payer_stats');
export const fetchQueue = (): Promise<QueueRow[]> => rpcRows<QueueRow>('cc_stuck_queue', { p_limit: 200 });
export const fetchQuality = async (): Promise<QualityRow | null> => (await rpcRows<QualityRow>('cc_data_quality'))[0] ?? null;
export const fetchInvoiceList = (f: DrillFilters, limit = 500, offset = 0): Promise<InvoiceListRow[]> =>
  rpcRows<InvoiceListRow>('cc_invoice_list', { p_bucket: f.bucket ?? null, p_payer_key: f.payerKey ?? null, p_at_risk_only: f.atRiskOnly ?? false, p_limit: limit, p_offset: offset });

export async function fetchBaselines(): Promise<BaselineRow[]> {
  const { data, error } = await supabase.from('cc_baselines')
    .select('id, version, window_start, window_end, timezone, trigger_source, note, metrics, sha256, created_at').order('version', { ascending: false }).limit(20);
  if (error) throw error;
  return (data ?? []) as BaselineRow[];
}
export async function createBaseline(note: string | null): Promise<string> {
  const { data, error } = await supabase.rpc('cc_create_baseline', { p_note: note, p_source: 'manual' });
  if (error) throw error;
  return data as string;
}
export async function verifyBaseline(id: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('cc_verify_baseline', { p_id: id });
  if (error) throw error;
  return data === true;
}

export async function fetchViews(): Promise<SavedView[]> {
  const { data, error } = await supabase.from('cc_saved_views').select('id, name, filters, created_at').order('name').limit(50);
  if (error) throw error;
  return (data ?? []) as SavedView[];
}
export async function saveView(name: string, filters: DrillFilters): Promise<void> {
  const { error } = await supabase.rpc('cc_save_view', { p_name: name, p_filters: filters });
  if (error) throw error;
}
export async function deleteView(id: string): Promise<void> {
  const { error } = await supabase.rpc('cc_delete_view', { p_id: id });
  if (error) throw error;
}

export async function fetchRecipients(): Promise<DigestRecipient[]> {
  const { data, error } = await supabase.from('cc_digest_recipients').select('id, email, unsubscribed_at').order('email').limit(10);
  if (error) throw error;
  return (data ?? []) as DigestRecipient[];
}
export async function saveDigest(enabled: boolean, emails: string[], lang: 'en' | 'fa'): Promise<void> {
  const { error } = await supabase.rpc('cc_set_digest', { p_enabled: enabled, p_emails: emails, p_lang: lang });
  if (error) throw error;
}
