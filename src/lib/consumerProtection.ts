/**
 * Consumer protection workspace: read model over existing tables. No new tables; every read goes through RLS.
 * Pure functions are exported for unit tests. NOT LEGAL ADVICE.
 */
import { supabase } from '@/lib/supabase';
import { displayState, isWorkBlocked } from '../../supabase/functions/_shared/rescission/windowLogic';
import type { RescissionWindow } from '@/lib/rescission';

export interface JobLite {
  id: string; customer_name: string | null; service_type: string | null; job_status: string | null;
  invoice_amount: number | null; started_at: string | null;
}
export interface CustomerLite { id: string; name: string | null; email: string | null }

export type LockState = 'notice_missing' | 'notice_overdue' | 'running' | 'early_start' | 'waived';
export const LOCK_STATES: readonly LockState[] = ['notice_missing', 'notice_overdue', 'running', 'early_start', 'waived'];

export interface LockRow {
  window: RescissionWindow; job: JobLite | null; customer: CustomerLite | null;
  state: LockState; locked: boolean; msLeft: number;
}

/** Work started while the hold was still in force. */
export function startedEarly(w: RescissionWindow, job: JobLite | null): boolean {
  if (!w.work_hold || w.status === 'waived' || w.status === 'cancelled' || !job?.started_at) return false;
  const started = Date.parse(job.started_at);
  return started >= Date.parse(w.signed_at) && (w.status === 'pending_notice' || started < Date.parse(w.closes_at));
}

/** Null when the window no longer needs attention on the lock tab. */
export function lockState(w: RescissionWindow, job: JobLite | null, now: Date): LockState | null {
  const shown = displayState({ status: w.status, closesAt: w.closes_at }, now);
  const live = now.getTime() < Date.parse(w.closes_at);
  if (shown === 'cancelled' || shown === 'closed') return null;
  if (shown === 'waived') return live ? 'waived' : null;
  if (startedEarly(w, job)) return 'early_start';
  if (shown === 'notice_overdue') return 'notice_overdue';
  return shown === 'pending_notice' ? 'notice_missing' : 'running';
}

export function buildLockRows(
  windows: readonly RescissionWindow[], jobs: ReadonlyMap<string, JobLite>,
  customers: ReadonlyMap<string, CustomerLite>, now: Date = new Date(),
): LockRow[] {
  return windows.flatMap((w) => {
    const job = (w.job_id && jobs.get(w.job_id)) || null;
    const state = lockState(w, job, now);
    if (!state) return [];
    return [{
      window: w, job, state,
      customer: (w.customer_id && customers.get(w.customer_id)) || null,
      locked: isWorkBlocked({ status: w.status, closesAt: w.closes_at, noticeDeliveredAt: w.notice_delivered_at, workHold: w.work_hold }, now),
      msLeft: Math.max(0, Date.parse(w.closes_at) - now.getTime()),
    }];
  });
}

export interface ClaimRow {
  id: string; status: string; claim_number: string | null; customer_name: string | null;
  approved_amount_cents: number | null; claimed_amount_cents: number | null;
  failure_date: string | null; warranty_expires_at: string | null;
}
export interface LedgerEntry { entry_type: string; amount_cents: number }

export function ledgerStats(windows: readonly RescissionWindow[], claims: readonly ClaimRow[], ledger: readonly LedgerEntry[] | null) {
  const cancelled = windows.filter((w) => w.status === 'cancelled').length;
  const byStatus: Record<string, number> = {};
  for (const c of claims) byStatus[c.status] = (byStatus[c.status] ?? 0) + 1;
  const sum = (type: string) => (ledger ?? []).reduce((a, e) => (e.entry_type === type ? a + Number(e.amount_cents) : a), 0);
  const written = sum('premium_written');
  return {
    contracts: windows.length,
    cancelled,
    cancelRate: windows.length ? cancelled / windows.length : null,
    claims: claims.length,
    byStatus,
    /** Dollars of paid claims per $100 of premium written; null without billing access or premiums. */
    costPer100: ledger && written > 0 ? (sum('claim_paid') / written) * 100 : null,
    expiredWarranty: claims.filter((c) => c.failure_date && c.warranty_expires_at && c.failure_date > c.warranty_expires_at).length,
  };
}

export const PAYMENT_BUCKETS = {
  held: ['held'], awaiting: ['completion_claimed'], released: ['released'], disputed: ['disputed'],
} as const;
export type PaymentBucket = keyof typeof PAYMENT_BUCKETS;

export function paymentCounts(states: readonly string[]): Record<PaymentBucket, number> {
  const out = { held: 0, awaiting: 0, released: 0, disputed: 0 };
  for (const key of Object.keys(PAYMENT_BUCKETS) as PaymentBucket[]) {
    out[key] = states.filter((s) => (PAYMENT_BUCKETS[key] as readonly string[]).includes(s)).length;
  }
  return out;
}

// ---- reads ------------------------------------------------------------------------------------
const PAGE = 1000;
/** Pages through a query so money totals are never silently truncated at the API row limit. */
async function all<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < 50 * PAGE; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE) return rows;
  }
  throw new Error('CONSUMER_PROTECTION_TOO_MANY_ROWS');
}

async function byIds<T extends { id: string }>(table: string, columns: string, ids: (string | null)[]): Promise<Map<string, T>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  const map = new Map<string, T>();
  for (let i = 0; i < unique.length; i += 100) {
    const { data, error } = await supabase.from(table).select(columns).in('id', unique.slice(i, i + 100));
    if (error) throw error;
    for (const row of (data ?? []) as unknown as T[]) map.set(row.id, row);
  }
  return map;
}

export const fetchJobs = (ids: (string | null)[]) => byIds<JobLite>('jobs', 'id, customer_name, service_type, job_status, invoice_amount, started_at', ids);
export const fetchCustomers = (ids: (string | null)[]) => byIds<CustomerLite>('customers', 'id, name, email', ids);

export const fetchClaims = () => all<ClaimRow>((a, b) => supabase.from('warranty_claims')
  .select('id, status, claim_number, customer_name, approved_amount_cents, claimed_amount_cents, failure_date, warranty_expires_at')
  .eq('claim_type', 'protection_plan').order('created_at', { ascending: false }).range(a, b));

export const fetchLedger = () => all<LedgerEntry>((a, b) => supabase.from('protection_ledger')
  .select('entry_type, amount_cents').order('id').range(a, b));

export const fetchPaymentStates = async () => (await all<{ state: string }>((a, b) => supabase
  .from('payment_protection_holds').select('state').order('id').range(a, b))).map((r) => r.state);

export interface OutcomePeriod {
  id: string; period_start: string; period_end: string; measured_uptime_pct: number; shortfall_pts: number;
  outcome_guarantee_quotes: { name: string; target_uptime_pct: number } | null;
}
export async function fetchOutcomes(): Promise<OutcomePeriod[]> {
  const { data, error } = await supabase.from('outcome_guarantee_periods')
    .select('id, period_start, period_end, measured_uptime_pct, shortfall_pts, outcome_guarantee_quotes(name, target_uptime_pct)')
    .order('period_end', { ascending: false }).limit(25);
  if (error) throw error;
  return (data ?? []) as unknown as OutcomePeriod[];
}

export interface PlanTerms {
  id: string; name: string; term_months: number; free_look_days: number; waiting_period_days: number;
  covered_items: string[]; exclusions: string[];
}
export async function fetchPlanTerms(): Promise<PlanTerms[]> {
  const { data, error } = await supabase.from('protection_plan_templates')
    .select('id, name, term_months, free_look_days, waiting_period_days, covered_items, exclusions')
    .eq('active', true).order('sort_order').limit(50);
  if (error) throw error;
  return (data ?? []) as PlanTerms[];
}

export async function fetchBusinessName(ownerId: string): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('company_name').eq('id', ownerId).maybeSingle();
  if (error) throw error;
  return (data?.company_name as string | null) ?? null;
}
