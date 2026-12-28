import { supabase } from '@/lib/supabase';
import {
  annualizedValueCents, computeProfitability, insertAgreementRows,
  type AgreementRow, type JobFinancial,
} from '@/lib/serviceAgreement';

export type SlaState = 'ok' | 'near' | 'breached';

export interface Breach { id: string; contract_id: string; penalty_amount_cents: number | null; resolved: boolean }
export interface Claim { contract_id: string; breach_id: string | null; claim_type: 'sla_credit' | string; status: string; approved_cents: number | null; settled_cents: number | null }
export interface Timer { contract_id: string; state: string; stopped_at: string | null }
type Job = { id: string; customer_id: string; created_at: string };

export interface LedgerRow {
  id: string; number: string; name: string; customerId: string | null; customer: string;
  type: AgreementRow['contract_type']; status: AgreementRow['status'];
  annualCents: number | null; marginPct: number | null; lowData: boolean;
  sla: SlaState; endDate: string | null; daysLeft: number | null;
  /** Unresolved breaches with a penalty and no live SLA-credit claim. */
  creditable: Breach[];
}

export interface Ledger { rows: LedgerRow[]; compliancePct: number | null; timersAvailable: boolean }

export function slaState(breaches: Breach[], timers: Timer[]): SlaState {
  const running = timers.filter((t) => !t.stopped_at);
  if (breaches.some((b) => !b.resolved) || running.some((t) => t.state === 'breached')) return 'breached';
  return running.some((t) => t.state === 'at_risk') ? 'near' : 'ok';
}

export function compliancePct(timers: Timer[], now = new Date()): number | null {
  const from = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const done = timers.filter((t) => t.stopped_at && Date.parse(t.stopped_at) >= from && (t.state === 'met' || t.state === 'missed'));
  return done.length ? (done.filter((t) => t.state === 'met').length / done.length) * 100 : null;
}

export function creditableBreaches(breaches: Breach[], claims: Claim[]): Breach[] {
  const claimed = new Set(claims.filter((c) => c.claim_type === 'sla_credit' && c.status !== 'denied').map((c) => c.breach_id));
  return breaches.filter((b) => !b.resolved && (b.penalty_amount_cents ?? 0) > 0 && !claimed.has(b.id));
}

export function daysLeft(end: string | null, now = new Date()): number | null {
  if (!end) return null;
  const [y, m, d] = end.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000);
}

export const isRenewalDue = (r: Pick<LedgerRow, 'status' | 'daysLeft'>) =>
  (r.status === 'active' || r.status === 'expiring_soon') && r.daysLeft !== null && r.daysLeft >= 0 && r.daysLeft <= 90;

const chunk = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
const rowsOf = <T,>(r: { data: unknown; error: unknown }): T[] => {
  if (r.error) throw new Error('ledger_load_failed');
  return (r.data ?? []) as T[];
};
const JOB_LIMIT = 1000;

export async function loadLedger(withMoney: boolean): Promise<Ledger> {
  const [c, b, cl, t] = await Promise.all([
    supabase.from('commercial_contracts').select('*, customer:customer_id (name)').neq('status', 'terminated').limit(500),
    supabase.from('contract_sla_breaches').select('id, contract_id, penalty_amount_cents, resolved').limit(1000),
    supabase.from('agreement_claims').select('contract_id, breach_id, claim_type, status, approved_cents, settled_cents').limit(1000),
    supabase.from('commercial_sla_timers').select('contract_id, state, stopped_at').order('started_at', { ascending: false }).limit(1000),
  ]);
  const contracts = rowsOf<AgreementRow & { customer: { name: string } | null }>(c);
  const breaches = rowsOf<Breach>(b);
  const claims = rowsOf<Claim>(cl);
  const timers = (t.error ? [] : (t.data ?? [])) as Timer[];

  // Same job attribution as the agreement detail page: customer jobs inside the term,
  // minus jobs already covered by a different contract.
  const customerIds = [...new Set(contracts.flatMap((x) => (x.customer_id ? [x.customer_id] : [])))];
  let jobs: Job[] = [];
  const financials = new Map<string, JobFinancial>();
  const coveredBy = new Map<string, string>();
  let moneyOk = withMoney;
  if (moneyOk && customerIds.length) {
    const j = await supabase.from('jobs').select('id, customer_id, created_at').in('customer_id', customerIds)
      .order('created_at', { ascending: false }).limit(JOB_LIMIT);
    jobs = (j.data ?? []) as Job[];
    // A truncated job list would overstate margins, so show none instead.
    moneyOk = !j.error && jobs.length < JOB_LIMIT;
    for (const ids of moneyOk ? chunk(jobs.map((x) => x.id), 150) : []) {
      const [f, v] = await Promise.all([
        supabase.from('job_profitability').select('job_id, revenue_cents, total_cost_cents, labor_cost_cents, material_cost_cents').in('job_id', ids),
        supabase.from('job_contract_coverage').select('job_id, contract_id').in('job_id', ids),
      ]);
      if (f.error || v.error) { moneyOk = false; break; }
      for (const r of (f.data ?? []) as JobFinancial[]) financials.set(r.job_id, r);
      for (const r of (v.data ?? []) as { job_id: string; contract_id: string }[]) coveredBy.set(r.job_id, r.contract_id);
    }
  }

  const rows = contracts.map((x): LedgerRow => {
    const own = breaches.filter((r) => r.contract_id === x.id);
    const ownClaims = claims.filter((r) => r.contract_id === x.id);
    const from = Date.parse(x.start_date ?? '1970-01-01');
    const to = x.end_date ? Date.parse(x.end_date) + 86400000 : Infinity;
    const ownJobs = jobs.filter((j) => j.customer_id === x.customer_id && Date.parse(j.created_at) >= from
      && Date.parse(j.created_at) < to && (coveredBy.get(j.id) ?? x.id) === x.id);
    const profit = moneyOk && x.customer_id ? computeProfitability({
      contract: x,
      jobs: ownJobs.flatMap((j) => financials.get(j.id) ?? []),
      breaches: own,
      claims: ownClaims as Parameters<typeof computeProfitability>[0]['claims'],
    }) : null;
    return {
      id: x.id, number: x.contract_number || x.id.slice(0, 8), name: x.contract_name,
      customerId: x.customer_id, customer: x.customer?.name ?? x.contract_name,
      type: x.contract_type, status: x.status,
      annualCents: withMoney ? annualizedValueCents(x) : null,
      marginPct: profit?.marginPct ?? null, lowData: profit?.lowConfidence ?? false,
      sla: slaState(own, timers.filter((r) => r.contract_id === x.id)),
      endDate: x.end_date, daysLeft: daysLeft(x.end_date),
      creditable: creditableBreaches(own, ownClaims),
    };
  });
  return { rows, compliancePct: compliancePct(timers), timersAvailable: !t.error };
}

/** One claim per breach; the unique index makes a double approval fail as a whole. */
export function approveSlaCredit(ownerId: string, row: LedgerRow) {
  const now = new Date().toISOString();
  return insertAgreementRows('agreement_claims', ownerId, row.creditable.map((b) => ({
    contract_id: row.id, breach_id: b.id, claim_type: 'sla_credit', status: 'approved',
    title: `SLA credit · ${row.number}`.slice(0, 200),
    claimed_cents: b.penalty_amount_cents, approved_cents: b.penalty_amount_cents, resolved_at: now,
  })));
}
