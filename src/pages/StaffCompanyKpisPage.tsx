/**
 * Staff view - /staff/company-kpis (wrapped in <StaffRoute>). Platform staff only.
 *
 * Vireek's own SaaS KPIs: MRR, new / churned MRR, logo churn, active accounts, trial -> paid conversion, AI cost per
 * account and gross margin. Subscription numbers come from the Stripe-derived ledger (subscription_mrr_events), cost
 * numbers from the append-only cost_ledger. A figure that cannot be computed from real data is shown as "No data"
 * with the reason - never as 0. Formulas: src/lib/companyKpis.ts. Definitions: docs/finance/company-kpis.md.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Kpi as Tile, Section, TableWrap, TD, TDR, TH, THR } from '@/components/staff/margins/shared';
import { fmtPct, fmtUsd } from '@/lib/analyticsFormat';
import { computeCompanyKpis, computeTrend, fmtMicroUsd, type CostSummary, type Kpi, type LedgerEvent } from '@/lib/companyKpis';
import { CompanyKpisError, fetchKpiCosts, fetchKpiEvents } from '@/lib/companyKpisApi';

const lastCompletedMonth = (): string => {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 7);
};
const currentMonth = () => new Date().toISOString().slice(0, 7);

const NO_DATA = 'No data';
const show = (k: Kpi, fmt: (n: number) => string): string => (k.value === null ? NO_DATA : fmt(k.value));
const reasonOf = (k: Kpi, fallback?: string): string | undefined => (k.value === null ? (k.reason ?? undefined) : fallback);
const cell = (k: Kpi, fmt: (n: number) => string): string => (k.value === null ? '—' : fmt(k.value));

const RESOURCE_LABEL: Record<string, string> = {
  llm_tokens: 'LLM tokens', voice_minutes: 'Voice minutes', stt: 'Speech-to-text', tts: 'Text-to-speech', sms_segments: 'SMS',
  telephony: 'Telephony', maps: 'Maps', storage: 'Storage', other_api: 'Other API',
};

export function StaffCompanyKpisPage() {
  const [month, setMonth] = useState(lastCompletedMonth());
  const [events, setEvents] = useState<LedgerEvent[] | null>(null);
  const [ledgerInfo, setLedgerInfo] = useState<{ oldestAt: string | null; newestAt: string | null; dropped: number } | null>(null);
  const [costs, setCosts] = useState<CostSummary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const [message, setMessage] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
    const id = ++requestId.current;
    setState('loading');
    try {
      const [ev, c] = await Promise.all([fetchKpiEvents(), fetchKpiCosts(month)]);
      if (id !== requestId.current) return; // a newer request superseded this one
      setEvents(ev.events);
      setLedgerInfo({ oldestAt: ev.oldestAt, newestAt: ev.newestAt, dropped: ev.dropped });
      setCosts(c);
      setState('ready');
    } catch (e) {
      if (id !== requestId.current) return;
      if (e instanceof CompanyKpisError && e.forbidden) setState('forbidden');
      else { setMessage(e instanceof Error ? e.message : 'Could not load company KPIs.'); setState('error'); }
    }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const kpis = useMemo(() => (events ? computeCompanyKpis({ month, events, costs }) : null), [events, costs, month]);
  const trend = useMemo(() => (events ? computeTrend(events, month, 6) : []), [events, month]);

  const mtd = kpis?.inProgress ? 'Month to date' : undefined;
  const estShare = kpis?.estimatedCostShareBp.value ?? null;

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8" aria-busy={state === 'loading'}>
      <header className="space-y-2">
        <Link to="/staff" className="text-sm text-accent hover:underline">← Staff</Link>
        <h1 className="text-2xl font-semibold text-text-primary">Company KPIs</h1>
        <p className="max-w-3xl text-sm text-text-secondary">
          Vireek&apos;s own subscription and cost metrics. Platform staff only. Months are UTC calendar months. MRR is list price from the Stripe subscription ledger (no discounts, one currency assumed); cost is variable usage cost from the cost ledger only. Missing data is shown as &quot;No data&quot;, never as zero.
        </p>
        <div className="flex flex-wrap items-end gap-3 pt-1">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-text-primary">Month</span>
            <input type="month" value={month} max={currentMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="focus-ring min-h-11 rounded-xl border border-border bg-bg-secondary px-3 py-2 text-sm text-text-primary" />
          </label>
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={state === 'loading'}>
            {state === 'loading' ? <Loader2 size={16} className="animate-spin" aria-hidden /> : null} Refresh
          </Button>
        </div>
      </header>

      {state === 'loading' && !kpis && <p role="status" className="flex items-center gap-2 text-sm text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</p>}
      {state === 'forbidden' && <p role="alert" className="rounded-xl border border-border bg-bg-secondary p-4 text-sm text-text-primary">This page is for platform staff only.</p>}
      {state === 'error' && (
        <div role="alert" className="space-y-3 rounded-xl border border-border bg-bg-secondary p-4">
          <p className="text-sm text-danger">{message}</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      )}

      {state === 'ready' && kpis && (
        <>
          {kpis.inProgress && <p role="status" className="rounded-xl bg-warning-subtle p-3 text-sm text-text-primary">This month is still in progress. Flows are month to date, and gross margin compares full-month MRR with cost so far, so it is provisional and will fall as usage accrues.</p>}
          {ledgerInfo?.oldestAt && <p className="text-xs text-text-secondary">Subscription ledger covers {new Date(ledgerInfo.oldestAt).toISOString().slice(0, 10)} to {ledgerInfo.newestAt ? new Date(ledgerInfo.newestAt).toISOString().slice(0, 10) : 'now'}. Customers who subscribed before the first event are not in these numbers.</p>}
          {kpis.rejectedLedgerRows + (ledgerInfo?.dropped ?? 0) > 0 && <p role="status" className="rounded-xl bg-warning-subtle p-3 text-sm text-text-primary">{kpis.rejectedLedgerRows + (ledgerInfo?.dropped ?? 0)} ledger rows were ignored as invalid.</p>}
          {estShare !== null && estShare > 0 && <p role="status" className="rounded-xl bg-bg-secondary p-3 text-sm text-text-secondary">{fmtPct(estShare)} of this month&apos;s variable cost is an estimate (not provider-reported), so cost-based figures are approximate.</p>}

          <section aria-label="Headline KPIs" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
            <Tile label="MRR" value={show(kpis.mrrCents, fmtUsd)} sub={reasonOf(kpis.mrrCents, 'At month end')} />
            <Tile label="New MRR" value={show(kpis.newMrrCents, fmtUsd)} sub={reasonOf(kpis.newMrrCents, mtd)} />
            <Tile label="Churned MRR" value={show(kpis.churnedMrrCents, fmtUsd)} sub={reasonOf(kpis.churnedMrrCents, mtd)} tone={kpis.churnedMrrCents.value ? 'bad' : undefined} />
            <Tile label="Logo churn" value={show(kpis.logoChurnBp, fmtPct)} sub={reasonOf(kpis.logoChurnBp, 'Of accounts paying at month start')} />
            <Tile label="Active accounts" value={show(kpis.activeAccounts, (n) => n.toLocaleString('en-US'))} sub={reasonOf(kpis.activeAccounts, 'Paying at month end')} />
            <Tile label="Trial → paid" value={show(kpis.trial.rateBp, fmtPct)}
              sub={kpis.trial.rateBp.value === null ? (kpis.trial.rateBp.reason ?? undefined) : `${kpis.trial.converted} converted · ${kpis.trial.lost} lost · ${kpis.trial.pending} pending`} />
            <Tile label="AI cost per account" value={show(kpis.aiCostPerAccountMicro, (n) => fmtMicroUsd(n))} sub={reasonOf(kpis.aiCostPerAccountMicro, 'LLM cost ÷ active paying accounts')} />
            <Tile label="Gross margin" value={show(kpis.grossMarginBp, fmtPct)}
              sub={reasonOf(kpis.grossMarginBp, kpis.inProgress ? 'Provisional' : '(MRR − variable cost) ÷ MRR')}
              tone={kpis.grossMarginBp.value !== null && kpis.grossMarginBp.value < 0 ? 'bad' : undefined} />
          </section>
          {kpis.trial.pending > 0 && kpis.trial.rateBp.value !== null && <p className="text-xs text-text-secondary">{kpis.trial.pending} trial(s) started this month are still running and are not in the conversion rate yet.</p>}
          {kpis.trial.excludedPriorPaying > 0 && <p className="text-xs text-text-secondary">{kpis.trial.excludedPriorPaying} trial(s) were excluded because the account was already paying.</p>}

          <Section title="Subscription trend (last 6 months)">
            <TableWrap caption="Subscription KPIs by month">
              <thead><tr className="border-b border-border"><th scope="col" className={TH}>Month</th><th scope="col" className={THR}>MRR</th><th scope="col" className={THR}>New</th><th scope="col" className={THR}>Churned</th><th scope="col" className={THR}>Logo churn</th><th scope="col" className={THR}>Active</th></tr></thead>
              <tbody>
                {trend.map((r) => (
                  <tr key={r.month} className="border-b border-border/70 last:border-0">
                    <th scope="row" className={`${TD} font-medium`}>{r.month}</th>
                    <td className={TDR}>{cell(r.mrrCents, fmtUsd)}</td><td className={TDR}>{cell(r.newMrrCents, fmtUsd)}</td><td className={TDR}>{cell(r.churnedMrrCents, fmtUsd)}</td>
                    <td className={TDR}>{cell(r.logoChurnBp, fmtPct)}</td><td className={TDR}>{cell(r.activeAccounts, (n) => String(n))}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
            <p className="mt-2 text-xs text-text-secondary">A dash means the ledger cannot answer for that month (it starts later). Cost figures are computed per selected month only.</p>
          </Section>

          <Section title="Variable cost by resource">
            {!costs || costs.events === 0 ? (
              <p className="text-sm text-text-secondary">No data: the cost ledger has no entries for {month}.</p>
            ) : (
              <>
                <TableWrap caption="Variable cost by resource type">
                  <thead><tr className="border-b border-border"><th scope="col" className={TH}>Resource</th><th scope="col" className={THR}>Cost</th><th scope="col" className={THR}>Estimated</th><th scope="col" className={THR}>Events</th></tr></thead>
                  <tbody>
                    {costs.byResource.map((r) => (
                      <tr key={r.resourceType} className="border-b border-border/70 last:border-0">
                        <th scope="row" className={`${TD} font-medium`}>{RESOURCE_LABEL[r.resourceType] ?? r.resourceType}</th>
                        <td className={TDR}>{fmtMicroUsd(r.costMicro)}</td>
                        <td className={TDR}>{r.costMicro > 0 ? fmtPct(Math.round((r.estimatedMicro * 10000) / r.costMicro)) : '—'}</td>
                        <td className={TDR}>{r.events.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
                <p className="mt-2 text-xs text-text-secondary">
                  Total {fmtMicroUsd(costs.totalMicro)}; {fmtMicroUsd(costs.unattributedMicro)} is not attributed to an account. Corrections are included as posted. Fixed and shared costs (phone numbers, hosting, support, payment fees) are not in the ledger and are excluded.
                </p>
              </>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
