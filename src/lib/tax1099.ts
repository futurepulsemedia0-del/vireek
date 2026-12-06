/**
 * 1099 reporting — client types, labels, summary maths and API. Reads go through RPC / RLS (scoped by the account owner);
 * TINs are never read back: the UI only ever sees tin_type + tin_last4. NO filing automation.
 */
import { supabase } from '@/lib/supabase';

export type TaxClassification = 'unknown' | 'individual' | 'c_corp' | 's_corp' | 'partnership' | 'trust_estate' | 'llc_c' | 'llc_s' | 'llc_p' | 'other';

export const CLASSIFICATION_LABEL: Record<TaxClassification, string> = {
  unknown: 'Not collected', individual: 'Individual / sole proprietor', c_corp: 'C corporation', s_corp: 'S corporation', partnership: 'Partnership',
  trust_estate: 'Trust / estate', llc_c: 'LLC taxed as C corp', llc_s: 'LLC taxed as S corp', llc_p: 'LLC taxed as partnership / disregarded', other: 'Other',
};

export const FLAG_LABEL: Record<string, string> = {
  missing_tin: 'No TIN', missing_address: 'Address incomplete', no_w9: 'No W-9 date', classification_unknown: 'Classification unknown',
  exempt_by_classification: 'Exempt (corporation)', below_threshold: 'Below threshold', card_payments_excluded: 'Card payments excluded',
};
/** Flags that block an IRS-ready export row. */
export const BLOCKING_FLAGS = ['missing_tin', 'missing_address'];

export interface TaxPayeeReportRow {
  id: string; legal_name: string; business_name: string | null; source: 'vendor' | 'employee' | 'manual'; tax_classification: TaxClassification;
  report_1099: 'auto' | 'always' | 'never'; address_line1: string | null; address_line2: string | null; city: string | null; state: string | null;
  postal_code: string | null; email: string | null; tin_type: 'ssn' | 'ein' | null; tin_last4: string | null; w9_received_on: string | null;
  backup_withholding: boolean; nec_cents: number; rents_cents: number; other_cents: number; card_cents: number; payment_count: number;
  reportable_cents: number; reportable: boolean; needs_filing: boolean; flags: string[];
}

export interface TaxReport {
  tax_year: number; threshold_cents: number; payees: TaxPayeeReportRow[];
  processing: { card_cents?: number; bank_cents?: number; count?: number; months?: { month: string; card_cents: number; bank_cents: number }[] };
}

export interface TaxPayeeRow {
  id: string; source: 'vendor' | 'employee' | 'manual'; legal_name: string; business_name: string | null; tax_classification: TaxClassification;
  report_1099: 'auto' | 'always' | 'never'; address_line1: string | null; address_line2: string | null; city: string | null; state: string | null;
  postal_code: string | null; email: string | null; tin_type: 'ssn' | 'ein' | null; tin_last4: string | null; w9_received_on: string | null;
  backup_withholding: boolean; notes: string | null;
}
export const PAYEE_COLUMNS =
  'id, source, legal_name, business_name, tax_classification, report_1099, address_line1, address_line2, city, state, postal_code, email, tin_type, tin_last4, w9_received_on, backup_withholding, notes';

export interface ReportSummary { needsFiling: number; reportableCents: number; blocked: number; cardExcludedCents: number }

export function summarizeReport(r: TaxReport | null): ReportSummary {
  const filing = (r?.payees ?? []).filter((p) => p.needs_filing);
  return {
    needsFiling: filing.length,
    reportableCents: filing.reduce((s, p) => s + p.reportable_cents, 0),
    blocked: filing.filter((p) => p.flags.some((f) => BLOCKING_FLAGS.includes(f))).length,
    cardExcludedCents: (r?.payees ?? []).reduce((s, p) => s + p.card_cents, 0),
  };
}

export const maskTin = (type: string | null, last4: string | null): string => (!last4 ? 'Not on file' : type === 'ein' ? `**-***${last4}` : `***-**-${last4}`);

export function normalizeThresholdInput(input: string): number | null {
  const v = input.trim().replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const cents = Math.round(Number(v) * 100);
  return cents >= 0 && cents <= 100_000_000 ? cents : null;
}

const rpcError = (e: { message?: string } | null, fallback: string) => new Error(e?.message || fallback);

async function fnError(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: unknown } | null)?.context;
  if (typeof Response !== 'undefined' && ctx instanceof Response) {
    try { const b = (await ctx.clone().json()) as { error?: unknown }; if (typeof b?.error === 'string' && b.error) return b.error; } catch { /* fall through */ }
  }
  return fallback;
}

export async function fetchTaxReport(year: number): Promise<TaxReport> {
  const { data, error } = await supabase.rpc('get_tax_1099_report', { p_year: year });
  if (error) throw rpcError(error, 'Could not load the 1099 report.');
  return data as TaxReport;
}

export async function fetchTaxPayees(ownerId: string): Promise<TaxPayeeRow[]> {
  const { data, error } = await supabase.from('tax_payees').select(PAYEE_COLUMNS).eq('user_id', ownerId).order('legal_name').limit(1000);
  if (error) throw error;
  return (data ?? []) as TaxPayeeRow[];
}

export async function syncTaxPayees(): Promise<number> {
  const { data, error } = await supabase.rpc('sync_tax_payees');
  if (error) throw rpcError(error, 'Could not sync payees.');
  return Number(data ?? 0);
}

export async function updateTaxPayee(id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc('update_tax_payee', { p_id: id, p: patch });
  if (error) throw rpcError(error, 'Could not save the payee.');
}

export async function createTaxPayee(patch: Record<string, unknown>): Promise<string> {
  const { data, error } = await supabase.rpc('create_tax_payee', { p: patch });
  if (error) throw rpcError(error, 'Could not create the payee.');
  return data as string;
}

export async function clearTaxPayeeTin(id: string): Promise<void> {
  const { error } = await supabase.rpc('clear_tax_payee_tin', { p_id: id });
  if (error) throw rpcError(error, 'Could not remove the TIN.');
}

export async function addManualPayment(v: { payeeId: string; paidOn: string; cents: number; category: string; method: string; note: string }): Promise<void> {
  const { error } = await supabase.rpc('add_tax_manual_payment', { p_payee: v.payeeId, p_paid_on: v.paidOn, p_amount_cents: v.cents, p_category: v.category, p_method: v.method, p_note: v.note || null });
  if (error) throw rpcError(error, 'Could not add the payment.');
}

export async function setThreshold(year: number, cents: number): Promise<void> {
  const { error } = await supabase.rpc('set_tax_1099_threshold', { p_year: year, p_cents: cents });
  if (error) throw rpcError(error, 'Could not save the threshold.');
}

export async function saveTin(payeeId: string, tin: string, tinType: 'ssn' | 'ein'): Promise<string> {
  const { data, error } = await supabase.functions.invoke('tax-1099-actions', { body: { action: 'save_tin', payee_id: payeeId, tin, tin_type: tinType } });
  if (error) throw new Error(await fnError(error, 'Could not save the TIN.'));
  return String((data as { tin_last4?: string })?.tin_last4 ?? '');
}

export interface ExportResult { filename: string; csv: string; exported: number; skipped: { id: string; name: string; reasons: string[] }[] }

export async function exportFiling(year: number, includeFullTin: boolean): Promise<ExportResult> {
  const { data, error } = await supabase.functions.invoke('tax-1099-actions', { body: { action: 'export', tax_year: year, include_full_tin: includeFullTin } });
  if (error) throw new Error(await fnError(error, 'Could not build the export.'));
  return data as ExportResult;
}
