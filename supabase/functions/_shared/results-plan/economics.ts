// Results Plan — staff economics (pure, no I/O). Input = rp_staff_economics() output.
// Per customer and outcome (outcome = charge job_type): revenue billed vs MODELLED cost-to-serve, dispute rate,
// cap/guarantee hits, margin, and a flat-plan counterfactual. Cost-to-serve uses the PLACEHOLDER model in
// unitEconomics.ts (no measured cost data is read here). Estimates are withheld below MIN_SAMPLE_JOBS.
import { UNIT_COST_DEFAULTS, directCostPerVerifiedJob, type UnitCostInputs } from './unitEconomics.ts';

/** TODO(owner): proposed default, unvalidated. Below this many served jobs no margin, rate or counterfactual is shown. */
export const MIN_SAMPLE_JOBS = 30;

export interface EconomicsAccountInput {
  user_id: string;
  company_name: string | null;
  status: string;
  opted_in_at: string | null;
  flat_plan_cents: number | null;
  currency: string | null;
  model: 'hybrid' | 'per_job' | null;
  base_fee_cents: number | null;
  monthly_floor_cents: number | null;
}

export interface EconomicsRowInput {
  user_id: string;
  month: string;
  outcome: string;
  jobs_served: number;
  jobs_posted: number;
  jobs_credited: number;
  jobs_voided: number;
  jobs_unposted: number;
  posted_cents: number;
  credited_cents: number;
  disputes: number;
  monthly_cap_hits: number;
  flat_cap_hits: number;
  guarantee_cap_hits: number;
  waived_cents: number;
}

export type EstimateBlock = null | 'insufficient_sample' | 'non_usd';

export interface Estimates {
  costCents: number;
  marginCents: number;
  /** null when revenue is 0 (no meaningful ratio). */
  marginPct: number | null;
  /** disputes / jobs served, 0..1. */
  disputeRate: number;
}

export type Counterfactual =
  | { available: false; reason: 'no_flat_price' | 'no_active_months' | 'insufficient_sample' | 'non_usd' }
  | {
      available: true;
      flatRevenueCents: number;
      flatCostCents: number;
      flatMarginCents: number;
      /** results margin minus flat margin; positive = Results Plan earned more. */
      marginDeltaCents: number;
      revenueDeltaCents: number;
      verdict: 'results_better' | 'flat_better' | 'even';
    };

export interface OutcomeEconomics {
  outcome: string;
  jobsServed: number;
  jobsPosted: number;
  jobsCredited: number;
  jobsVoided: number;
  jobsUnposted: number;
  grossBilledCents: number;
  creditedCents: number;
  /** Revenue still standing after credits (posted charges only). */
  netRevenueCents: number;
  disputes: number;
  monthlyCapHits: number;
  flatCapHits: number;
  guaranteeCapHits: number;
  capHits: number;
  waivedCents: number;
  sufficient: boolean;
  estimateBlock: EstimateBlock;
  estimates: Estimates | null;
}

export interface AccountEconomics extends Omit<OutcomeEconomics, 'outcome'> {
  userId: string;
  name: string;
  status: string;
  currency: string;
  activeMonths: string[];
  /** Hybrid base fee + per-job monthly floor top-ups for the active months. */
  fixedRevenueCents: number;
  /** netRevenueCents + fixedRevenueCents. */
  totalRevenueCents: number;
  counterfactual: Counterfactual;
  outcomes: OutcomeEconomics[];
}

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const isMonth = (m: string): boolean => MONTH_RE.test(m);
const idx = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const fromIdx = (i: number): string => `${String(Math.floor(i / 12)).padStart(4, '0')}-${String((i % 12) + 1).padStart(2, '0')}`;

/** Inclusive month list; [] for an invalid or reversed range. */
export function monthsBetween(from: string, to: string): string[] {
  if (!isMonth(from) || !isMonth(to) || idx(from) > idx(to)) return [];
  const out: string[] = [];
  for (let i = idx(from); i <= idx(to); i++) out.push(fromIdx(i));
  return out;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Modelled cost-to-serve in cents. Direct cost per served job + payment fees on revenue (+ fixed fee per posted job). */
export function costCents(jobsServed: number, jobsPosted: number, netRevenueCents: number, i: UnitCostInputs = UNIT_COST_DEFAULTS): number {
  return Math.round(jobsServed * directCostPerVerifiedJob(i) * 100 + netRevenueCents * i.paymentPercentFee + jobsPosted * i.paymentFixedFee * 100);
}

interface Acc {
  served: number; posted: number; credited: number; voided: number; unposted: number;
  postedCents: number; creditedCents: number; disputes: number; mCap: number; fCap: number; gCap: number; waived: number;
}
const blank = (): Acc => ({ served: 0, posted: 0, credited: 0, voided: 0, unposted: 0, postedCents: 0, creditedCents: 0, disputes: 0, mCap: 0, fCap: 0, gCap: 0, waived: 0 });
function add(a: Acc, r: EconomicsRowInput): void {
  a.served += num(r.jobs_served); a.posted += num(r.jobs_posted); a.credited += num(r.jobs_credited); a.voided += num(r.jobs_voided);
  a.unposted += num(r.jobs_unposted); a.postedCents += num(r.posted_cents); a.creditedCents += num(r.credited_cents); a.disputes += num(r.disputes);
  a.mCap += num(r.monthly_cap_hits); a.fCap += num(r.flat_cap_hits); a.gCap += num(r.guarantee_cap_hits); a.waived += num(r.waived_cents);
}

function facts(a: Acc) {
  return {
    jobsServed: a.served, jobsPosted: a.posted, jobsCredited: a.credited, jobsVoided: a.voided, jobsUnposted: a.unposted,
    grossBilledCents: a.postedCents + a.creditedCents, creditedCents: a.creditedCents, netRevenueCents: a.postedCents,
    disputes: a.disputes, monthlyCapHits: a.mCap, flatCapHits: a.fCap, guaranteeCapHits: a.gCap, capHits: a.mCap + a.fCap + a.gCap, waivedCents: a.waived,
  };
}

function estimate(a: Acc, revenueCents: number, currency: string, minSample: number, cost: UnitCostInputs): { sufficient: boolean; block: EstimateBlock; est: Estimates | null } {
  const sufficient = a.served >= minSample;
  const block: EstimateBlock = !sufficient ? 'insufficient_sample' : currency !== 'USD' ? 'non_usd' : null;
  if (block) return { sufficient, block, est: null };
  const c = costCents(a.served, a.posted, revenueCents, cost);
  const m = revenueCents - c;
  return { sufficient, block, est: { costCents: c, marginCents: m, marginPct: revenueCents > 0 ? round1((m / revenueCents) * 100) : null, disputeRate: a.served > 0 ? a.disputes / a.served : 0 } };
}

export function buildEconomics(input: {
  accounts: readonly EconomicsAccountInput[];
  rows: readonly EconomicsRowInput[];
  from: string;
  to: string;
  now?: Date;
  minSample?: number;
  cost?: UnitCostInputs;
}): AccountEconomics[] {
  const { accounts, rows, from, to } = input;
  const minSample = input.minSample ?? MIN_SAMPLE_JOBS;
  const cost = input.cost ?? UNIT_COST_DEFAULTS;
  const nowMonth = (input.now ?? new Date()).toISOString().slice(0, 7);
  const window = monthsBetween(from, to);
  if (window.length === 0) return [];

  const byUser = new Map<string, EconomicsRowInput[]>();
  for (const r of rows) {
    if (!isMonth(r.month) || r.month < from || r.month > to) continue;
    const list = byUser.get(r.user_id);
    if (list) list.push(r); else byUser.set(r.user_id, [r]);
  }

  const out: AccountEconomics[] = [];
  for (const a of accounts) {
    const urows = byUser.get(a.user_id) ?? [];
    const currency = (a.currency ?? 'USD').toUpperCase();
    const optIn = a.opted_in_at && isMonth(a.opted_in_at.slice(0, 7)) ? a.opted_in_at.slice(0, 7) : null;
    const rowMonths = new Set(urows.map((r) => r.month));
    const activeMonths = window.filter((m) => m <= nowMonth && (optIn ? m >= optIn : rowMonths.has(m)));

    const total = blank();
    const perOutcome = new Map<string, Acc>();
    const postedByMonth = new Map<string, number>();
    for (const r of urows) {
      add(total, r);
      const key = (r.outcome || 'unspecified').toLowerCase();
      const o = perOutcome.get(key) ?? blank();
      add(o, r);
      perOutcome.set(key, o);
      postedByMonth.set(r.month, (postedByMonth.get(r.month) ?? 0) + num(r.posted_cents));
    }

    let fixed = 0;
    if (a.model === 'hybrid') fixed += num(a.base_fee_cents) * activeMonths.length;
    if (a.model === 'per_job' && num(a.monthly_floor_cents) > 0) {
      for (const m of activeMonths) fixed += Math.max(0, num(a.monthly_floor_cents) - (postedByMonth.get(m) ?? 0));
    }
    const totalRevenue = total.postedCents + fixed;
    const e = estimate(total, totalRevenue, currency, minSample, cost);

    let counterfactual: Counterfactual;
    if (e.block) counterfactual = { available: false, reason: e.block };
    else if (a.flat_plan_cents === null || a.flat_plan_cents === undefined || a.flat_plan_cents <= 0) counterfactual = { available: false, reason: 'no_flat_price' };
    else if (activeMonths.length === 0) counterfactual = { available: false, reason: 'no_active_months' };
    else {
      // Same jobs, same modelled direct cost; only the price changes. One flat invoice per month.
      const flatRevenue = a.flat_plan_cents * activeMonths.length;
      const flatCost = Math.round(total.served * directCostPerVerifiedJob(cost) * 100 + flatRevenue * cost.paymentPercentFee + activeMonths.length * cost.paymentFixedFee * 100);
      const flatMargin = flatRevenue - flatCost;
      const delta = (e.est as Estimates).marginCents - flatMargin;
      counterfactual = {
        available: true, flatRevenueCents: flatRevenue, flatCostCents: flatCost, flatMarginCents: flatMargin,
        marginDeltaCents: delta, revenueDeltaCents: totalRevenue - flatRevenue,
        verdict: delta > 0 ? 'results_better' : delta < 0 ? 'flat_better' : 'even',
      };
    }

    const outcomes: OutcomeEconomics[] = [...perOutcome.entries()].map(([outcome, acc]) => {
      const oe = estimate(acc, acc.postedCents, currency, minSample, cost); // fixed fees belong to the account, not to an outcome
      return { outcome, ...facts(acc), sufficient: oe.sufficient, estimateBlock: oe.block, estimates: oe.est };
    }).sort((x, y) => y.jobsServed - x.jobsServed || x.outcome.localeCompare(y.outcome));

    out.push({
      userId: a.user_id, name: a.company_name ?? a.user_id.slice(0, 8), status: a.status, currency, activeMonths,
      ...facts(total), fixedRevenueCents: fixed, totalRevenueCents: totalRevenue,
      sufficient: e.sufficient, estimateBlock: e.block, estimates: e.est, counterfactual, outcomes,
    });
  }
  return out.sort((x, y) => y.jobsServed - x.jobsServed || x.name.localeCompare(y.name));
}

/** Portfolio facts only (no estimates). Totals are withheld when accounts bill in more than one currency. */
export function summarizeEconomics(list: readonly AccountEconomics[]): { currency: string | null; accounts: number; insufficientAccounts: number; jobsServed: number; grossBilledCents: number; creditedCents: number; totalRevenueCents: number } {
  const currencies = new Set(list.map((a) => a.currency));
  const single = currencies.size <= 1;
  return {
    currency: single ? ([...currencies][0] ?? null) : null,
    accounts: list.length,
    insufficientAccounts: list.filter((a) => !a.sufficient).length,
    jobsServed: list.reduce((s, a) => s + a.jobsServed, 0),
    grossBilledCents: single ? list.reduce((s, a) => s + a.grossBilledCents, 0) : 0,
    creditedCents: single ? list.reduce((s, a) => s + a.creditedCents, 0) : 0,
    totalRevenueCents: single ? list.reduce((s, a) => s + a.totalRevenueCents, 0) : 0,
  };
}
