import { supabase, type CashFlowSnapshot, type Job, type Lead, type Call } from '@/lib/supabase';
import { fetchCases, type LeakType } from '@/lib/revenueProtection';
import { computeClickToCash, fetchAttributionTouches, fetchChannelSpend } from '@/lib/clickToCashAttribution';
import { fetchProfitabilityRows } from '@/lib/jobCosting';
import type { UnderpricedJobRow } from '@/lib/underpricing';
import { loadPriceTests, type PriceTest } from './priceTests';

export interface WarRoomData {
  sub: { fa: string; en: string };
  leaks: { id: string; amt: number; kind: 'M' | 'E'; pct: number; n: number }[];
  recovered: Record<string, number>;
  jobs: { id: string; svc: string; tech: string; loc: string; cost: number; price: number; margin: number | null }[];
  inflow: number[];
  outflow: number[];
  open: number;
  exps: PriceTest[];
  locs: { id: string; name: string }[];
  c2c: { s: string; spend: number; leads: number; jobs: number; rev: number }[];
}

export const EMPTY_DATA: WarRoomData = {
  sub: { fa: 'USD', en: 'USD' }, leaks: [], recovered: {}, jobs: [], inflow: [], outflow: [], open: 0, exps: [], locs: [], c2c: [],
};

const DAY = 86_400_000;
// The engine renders with innerHTML, so every database string is escaped here.
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0);

export async function loadWarRoom(): Promise<WarRoomData> {
  const [jobsRes, leadsRes, callsRes, cashRes, underRes, cases, touches, spend, profit] = await Promise.all([
    supabase.from('jobs').select('*'),
    supabase.from('leads').select('*'),
    supabase.from('calls').select('*'),
    supabase.from('cash_flow_snapshots').select('*').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('underpriced_jobs').select('*'),
    fetchCases(),
    fetchAttributionTouches(),
    fetchChannelSpend(),
    fetchProfitabilityRows(),
  ]);
  const failed = [jobsRes, leadsRes, callsRes, cashRes, underRes].find((r) => r.error);
  if (failed?.error) throw failed.error;

  const jobs = (jobsRes.data ?? []) as Job[];
  const calls = (callsRes.data ?? []) as Call[];
  const under = ((underRes.data ?? []) as UnderpricedJobRow[]).filter((r) => r.underprice_cents > 0);
  const snap = cashRes.data as CashFlowSnapshot | null;
  const now = Date.now();
  const age = (iso: string | null | undefined) => (iso ? now - new Date(iso).getTime() : NaN);

  const paid = jobs.filter((j) => j.invoice_status === 'paid' && j.invoice_amount);
  const avgTicket = paid.length ? sum(paid, (j) => Number(j.invoice_amount)) / paid.length : 0;
  const missed = calls.filter((c) => String(c.status) === 'missed' && age(c.call_datetime) <= 30 * DAY);
  const overdue = jobs.filter((j) => j.invoice_status === 'sent' && age(j.scheduled_datetime) > 30 * DAY);
  const byType = (t: LeakType) => cases.active.filter((c) => c.leak_type === t);
  const caseLeak = (id: string, t: LeakType, kind: 'M' | 'E', pct: number) => ({
    id, kind, pct, n: byType(t).length, amt: Math.round(sum(byType(t), (c) => c.at_risk_cents) / 100),
  });
  const won = (t: LeakType) =>
    Math.round(sum(cases.closed.filter((c) => c.leak_type === t && c.stage === 'verified'), (c) => c.verified_amount_cents ?? 0) / 100);

  const funnel = computeClickToCash(
    jobs, (leadsRes.data ?? []) as Lead[], calls, touches, spend, profit, new Date(now - 365 * DAY), new Date(now),
  );
  const today = new Date();

  const locRes = await supabase.from('business_locations').select('id,name').neq('status', 'archived').order('name');
  if (locRes.error) throw locRes.error;
  const jobLoc = new Map(
    (jobs as (Job & { location_id?: string | null })[]).map((j) => [j.id, j.location_id ?? '']),
  );

  return {
    sub: {
      fa: `دلار · ${today.toLocaleString('fa-IR', { dateStyle: 'full', timeStyle: 'short' })}`,
      en: `USD · as of ${today.toLocaleString('en-US', { dateStyle: 'full', timeStyle: 'short' })}`,
    },
    leaks: [
      { id: 'calls', kind: 'E', pct: 0.22, n: missed.length, amt: Math.round(missed.length * avgTicket) },
      caseLeak('quotes', 'quote_not_followed_up', 'E', 0.22),
      { id: 'invoices', kind: 'M', pct: 0, n: overdue.length, amt: Math.round(sum(overdue, (j) => Number(j.invoice_amount ?? 0))) },
      { id: 'underpriced', kind: 'M', pct: 0, n: under.length, amt: Math.round(sum(under, (r) => r.underprice_cents) / 100) },
      caseLeak('unbilled', 'unbilled_job', 'M', 0),
    ],
    recovered: { quotes: won('quote_not_followed_up'), unbilled: won('unbilled_job') },
    jobs: under.map((r) => ({
      id: esc(r.job_id.slice(0, 8)), svc: esc(r.service_type ?? '—'), tech: esc(r.customer_name), loc: jobLoc.get(r.job_id) ?? '',
      cost: r.book_price_cents / 100, price: r.invoice_cents / 100, margin: r.margin_pct,
    })),
    inflow: snap?.weeks.map((w) => w.committed_inflow) ?? [],
    outflow: snap?.weeks.map((w) => w.fixed_outflow + w.variable_outflow) ?? [],
    open: snap?.starting_balance ?? 0,
    exps: await loadPriceTests(),
    locs: (locRes.data ?? []).map((l) => ({ id: String(l.id), name: String(l.name) })),
    c2c: funnel.channels.map((c) => {
      const f = c as unknown as Record<string, number | string>;
      return {
        s: esc(String(f.channel)), spend: Number(f.spendCents ?? 0) / 100, leads: Number(f.leads ?? 0),
        jobs: Number(f.jobsBooked ?? 0), rev: Number(f.revenueCents ?? 0) / 100,
      };
    }),
  };
}
