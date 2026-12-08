/**
 * Staff view - /staff/unit-economics (wrapped in <StaffRoute>). Platform staff only.
 *
 * Live unit economics of Vireek itself, per customer account: month revenue vs variable cost (voice minutes, STT, TTS,
 * LLM tokens, SMS, telephony, other), with accounts that have a negative or below-threshold gross margin flagged.
 * The threshold is a staff setting (unit_economics_settings). Formulas: src/lib/accountUnitEconomics.ts.
 * Cost rows are labelled measured or estimated from their ledger basis; revenue basis is shown per account.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/contexts/ToastContext';
import { Field, INPUT, Kpi, Section, TableWrap, TD, TDR, TH, THR } from '@/components/staff/margins/shared';
import { fmtPct, fmtUsd } from '@/lib/analyticsFormat';
import { fmtMicroUsd } from '@/lib/companyKpis';
import {
  BUCKET_LABEL, COST_BUCKETS, REVENUE_BASIS_LABEL, bucketBasis, classifyAccount, parseThresholdInput, sortBySeverity, summarize, thresholdToBp,
  type AccountEconomicsReport, type AccountMargin, type MarginStatus,
} from '@/lib/accountUnitEconomics';
import { AccountEconomicsError, fetchAccountEconomics, saveMinGrossMarginPct } from '@/lib/accountUnitEconomicsApi';

const currentMonth = () => new Date().toISOString().slice(0, 7);

const STATUS_LABEL: Record<MarginStatus, string> = {
  negative: 'Negative margin', below_threshold: 'Below threshold', no_revenue: 'Cost, no revenue', revenue_unknown: 'Revenue unknown',
  no_cost: 'No metered cost', no_activity: 'No activity', ok: 'OK',
};
const STATUS_STYLE: Record<MarginStatus, string> = {
  negative: 'bg-danger/10 text-danger', no_revenue: 'bg-danger/10 text-danger', below_threshold: 'bg-warning/10 text-warning',
  revenue_unknown: 'bg-bg-tertiary text-text-secondary', no_cost: 'bg-bg-tertiary text-text-secondary', no_activity: 'bg-bg-tertiary text-text-secondary', ok: 'bg-success/10 text-success',
};
const BASIS_TAG: Record<string, string> = { none: '', measured: 'Measured', mixed: 'Part estimated', estimated: 'Estimated' };
const SOURCE_BASIS: Record<string, string> = { estimated: 'Estimated', provider_reported: 'Provider-reported', invoiced: 'Invoiced' };
const RESOURCE_LABEL: Record<string, string> = {
  llm_tokens: 'LLM tokens', voice_minutes: 'Voice minutes', stt: 'Speech-to-text', tts: 'Text-to-speech', sms_segments: 'SMS',
  telephony: 'Telephony', maps: 'Maps', storage: 'Storage', other_api: 'Other API',
};

type Filter = 'flagged' | 'all' | MarginStatus;

function StatusTag({ status }: { status: MarginStatus }) {
  // Text always accompanies the colour.
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

const marginText = (m: AccountMargin): string => (m.marginBp === null ? '—' : fmtPct(m.marginBp));
const nameOf = (m: AccountMargin): string => m.companyName?.trim() || m.email || m.accountId.slice(0, 8);

export function StaffUnitEconomicsPage() {
  const { toast } = useToast();
  const [month, setMonth] = useState(currentMonth());
  const [report, setReport] = useState<AccountEconomicsReport | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error' | 'forbidden'>('loading');
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState<Filter>('flagged');
  const [thresholdText, setThresholdText] = useState('');
  const [thresholdError, setThresholdError] = useState('');
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return;
    const id = ++requestId.current;
    setState('loading');
    try {
      const r = await fetchAccountEconomics(month);
      if (id !== requestId.current) return;
      setReport(r);
      setThresholdText(r.minGrossMarginPct === null ? '' : String(r.minGrossMarginPct));
      setState('ready');
    } catch (e) {
      if (id !== requestId.current) return;
      if (e instanceof AccountEconomicsError && e.forbidden) setState('forbidden');
      else { setMessage(e instanceof Error ? e.message : 'Could not load unit economics.'); setState('error'); }
    }
  }, [month]);
  useEffect(() => { void load(); }, [load]);

  const minBp = thresholdToBp(report?.minGrossMarginPct);
  const rows = useMemo(() => (report ? sortBySeverity(report.accounts.map((a) => classifyAccount(a, minBp))) : []), [report, minBp]);
  const portfolio = useMemo(() => summarize(rows), [rows]);
  const visible = useMemo(() => rows.filter((r) => (filter === 'all' ? true : filter === 'flagged' ? r.flagged : r.status === filter)), [rows, filter]);

  const saveThreshold = async () => {
    const parsed = parseThresholdInput(thresholdText);
    if (!parsed.ok) { setThresholdError(parsed.error); return; }
    setThresholdError('');
    setSaving(true);
    try {
      const stored = await saveMinGrossMarginPct(parsed.value);
      setReport((r) => (r ? { ...r, minGrossMarginPct: stored } : r));
      toast(stored === null ? 'Threshold cleared. Only negative margins are flagged.' : `Threshold saved: ${stored}%.`, 'success');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not save the threshold.', 'error');
    } finally { setSaving(false); }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8" aria-busy={state === 'loading'}>
      <header className="space-y-2">
        <Link to="/staff" className="text-sm text-accent hover:underline">← Staff</Link>
        <h1 className="text-2xl font-semibold text-text-primary">Unit economics per account</h1>
        <p className="max-w-3xl text-sm text-text-secondary">
          Month revenue vs variable cost for each customer account. Platform staff only; months are UTC calendar months. Revenue is the Stripe MRR in effect at month end (list price, no discounts or overage); cost is variable usage cost from the cost ledger. Fixed and shared costs are not included.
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

      {state === 'loading' && !report && <p role="status" className="flex items-center gap-2 text-sm text-text-secondary"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading…</p>}
      {state === 'forbidden' && <p role="alert" className="rounded-xl border border-border bg-bg-secondary p-4 text-sm text-text-primary">This page is for platform staff only.</p>}
      {state === 'error' && (
        <div role="alert" className="space-y-3 rounded-xl border border-border bg-bg-secondary p-4">
          <p className="text-sm text-danger">{message}</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>Try again</Button>
        </div>
      )}

      {report && state !== 'forbidden' && (
        <>
          {report.partialMonth && <p role="status" className="rounded-xl bg-warning-subtle p-3 text-sm text-text-primary">This month is still in progress. Revenue is the full monthly subscription, cost is usage so far, so margins are provisional and will fall as usage accrues. A negative margin now is already real.</p>}
          {report.truncated && <p role="status" className="rounded-xl bg-warning-subtle p-3 text-sm text-text-primary">Showing the {report.accounts.length.toLocaleString('en-US')} highest-cost accounts of {report.accountsWithActivity.toLocaleString('en-US')} with activity. Totals below cover the accounts shown.</p>}
          {report.droppedAccounts > 0 && <p role="status" className="rounded-xl bg-warning-subtle p-3 text-sm text-text-primary">{report.droppedAccounts} account row(s) had an unexpected shape and were ignored.</p>}
          {report.unmappedMicro !== 0 && <p className="text-xs text-text-secondary">{fmtMicroUsd(report.unmappedMicro)} of this month&apos;s cost is not attributed to a customer account (no account id, or a staff/team-member id) and is not in the rows below.</p>}

          <section aria-label="Portfolio summary" className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Flagged accounts" value={String(portfolio.flagged)} sub={`${portfolio.byStatus.negative} negative · ${portfolio.byStatus.below_threshold} below threshold · ${portfolio.byStatus.no_revenue} cost without revenue`} tone={portfolio.flagged > 0 ? 'bad' : undefined} />
            <Kpi label="Gross margin (known revenue)" value={portfolio.marginBp === null ? 'No data' : fmtPct(portfolio.marginBp)} sub={portfolio.marginBp === null ? (portfolio.marginReason ?? undefined) : `${portfolio.knownRevenueAccounts} accounts`} tone={portfolio.marginBp !== null && portfolio.marginBp < 0 ? 'bad' : undefined} />
            <Kpi label="Revenue (known)" value={portfolio.knownRevenueAccounts === 0 ? 'No data' : fmtUsd(portfolio.revenueCents)} sub="Stripe MRR, plus list-price estimates where marked" />
            <Kpi label="Variable cost" value={fmtMicroUsd(portfolio.costMicroKnownRevenue + portfolio.costMicroUnknownRevenue)}
              sub={portfolio.estimatedShareBp === null ? 'No cost recorded' : `${fmtPct(portfolio.estimatedShareBp)} estimated${portfolio.costMicroUnknownRevenue > 0 ? ` · ${fmtMicroUsd(portfolio.costMicroUnknownRevenue)} on accounts with unknown revenue` : ''}`} />
          </section>

          <Section title="Flag threshold">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Minimum gross margin (%)" hint="Accounts below this are flagged. Leave empty for no threshold: then only negative margins are flagged. A margin equal to the threshold is not flagged.">
                <input inputMode="decimal" value={thresholdText} onChange={(e) => { setThresholdText(e.target.value); setThresholdError(''); }} className={`${INPUT} w-40`} aria-invalid={thresholdError ? true : undefined} />
              </Field>
              <Button size="sm" onClick={() => void saveThreshold()} loading={saving} loadingLabel="Saving…">Save threshold</Button>
            </div>
            {thresholdError && <p role="alert" className="mt-2 text-sm text-danger">{thresholdError}</p>}
            <p className="mt-2 text-xs text-text-secondary">Current: {report.minGrossMarginPct === null ? 'not set (TODO(owner): choose the minimum acceptable gross margin)' : `${report.minGrossMarginPct}%`}.</p>
          </Section>

          <Section title="Accounts" aside={
            <label className="flex items-center gap-2 text-sm">
              <span className="text-text-secondary">Show</span>
              <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="focus-ring min-h-11 rounded-xl border border-border bg-bg-primary px-3 py-2 text-sm text-text-primary">
                <option value="flagged">Flagged only</option><option value="all">All with activity</option>
                {(Object.keys(STATUS_LABEL) as MarginStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
            </label>
          }>
            {rows.length === 0 ? (
              <p className="text-sm text-text-secondary">No data: no account has revenue or recorded cost in {report.month.slice(0, 7)}.</p>
            ) : visible.length === 0 ? (
              <p className="text-sm text-text-secondary">No accounts match this filter.</p>
            ) : (
              <>
                <ul className="space-y-3 sm:hidden" aria-label="Accounts">
                  {visible.map((m) => (
                    <li key={m.accountId} className="rounded-xl border border-border bg-bg-primary p-4">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 break-words font-medium text-text-primary">{nameOf(m)}</p>
                        <StatusTag status={m.status} />
                      </div>
                      <p className="mt-0.5 text-xs text-text-secondary">{m.planTier} · {REVENUE_BASIS_LABEL[m.revenueBasis]}</p>
                      <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
                        <div><dt className="text-xs text-text-secondary">Revenue</dt><dd className="tabular-nums">{m.revenueCents === null ? '—' : fmtUsd(m.revenueCents)}</dd></div>
                        <div><dt className="text-xs text-text-secondary">Cost</dt><dd className="tabular-nums">{fmtMicroUsd(m.totalMicro)}</dd></div>
                        <div><dt className="text-xs text-text-secondary">Margin</dt><dd className="tabular-nums">{marginText(m)}</dd></div>
                      </dl>
                      <ul className="mt-3 space-y-1 text-xs text-text-secondary">
                        {COST_BUCKETS.filter((b) => m.buckets[b].micro !== 0).map((b) => (
                          <li key={b} className="flex justify-between gap-2"><span>{BUCKET_LABEL[b]}{BASIS_TAG[bucketBasis(m.buckets[b])] ? ` · ${BASIS_TAG[bucketBasis(m.buckets[b])]}` : ''}</span><span className="tabular-nums">{fmtMicroUsd(m.buckets[b].micro)}</span></li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
                <div className="hidden sm:block">
                  <TableWrap caption="Per-account revenue, variable cost by resource and gross margin">
                    <thead>
                      <tr className="border-b border-border">
                        <th scope="col" className={TH}>Account</th><th scope="col" className={TH}>Status</th><th scope="col" className={THR}>Revenue</th>
                        {COST_BUCKETS.map((b) => <th key={b} scope="col" className={THR}>{BUCKET_LABEL[b].split(' (')[0]}</th>)}
                        <th scope="col" className={THR}>Total cost</th><th scope="col" className={THR}>Margin</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((m) => (
                        <tr key={m.accountId} className="border-b border-border/70 last:border-0">
                          <th scope="row" className={`${TD} max-w-[14rem] font-medium`}><span className="block truncate" title={m.email ?? undefined}>{nameOf(m)}</span><span className="block text-xs font-normal text-text-secondary">{m.planTier} · {REVENUE_BASIS_LABEL[m.revenueBasis]}</span></th>
                          <td className={TD}><StatusTag status={m.status} /></td>
                          <td className={TDR}>{m.revenueCents === null ? '—' : fmtUsd(m.revenueCents)}</td>
                          {COST_BUCKETS.map((b) => {
                            const tag = BASIS_TAG[bucketBasis(m.buckets[b])];
                            return <td key={b} className={TDR}>{m.buckets[b].micro === 0 ? '—' : fmtMicroUsd(m.buckets[b].micro)}{tag && bucketBasis(m.buckets[b]) !== 'measured' ? <span className="block text-xs font-normal text-text-secondary">{tag}</span> : null}</td>;
                          })}
                          <td className={TDR}>{fmtMicroUsd(m.totalMicro)}</td>
                          <td className={TDR}>{marginText(m)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                </div>
              </>
            )}
          </Section>

          <Section title="Which cost sources are estimated">
            {report.sources.length === 0 ? (
              <p className="text-sm text-text-secondary">No data: the cost ledger has no entries for this month.</p>
            ) : (
              <>
                <TableWrap caption="Cost ledger entries by resource, provider and basis">
                  <thead><tr className="border-b border-border"><th scope="col" className={TH}>Resource</th><th scope="col" className={TH}>Provider</th><th scope="col" className={TH}>Basis</th><th scope="col" className={THR}>Cost</th><th scope="col" className={THR}>Entries</th></tr></thead>
                  <tbody>
                    {report.sources.map((s) => (
                      <tr key={`${s.resourceType}|${s.provider}|${s.basis}`} className="border-b border-border/70 last:border-0">
                        <th scope="row" className={`${TD} font-medium`}>{RESOURCE_LABEL[s.resourceType] ?? s.resourceType}</th>
                        <td className={TD}>{s.provider}</td>
                        <td className={TD}><span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${s.basis === 'estimated' ? 'bg-warning/10 text-warning' : 'bg-success/10 text-success'}`}>{SOURCE_BASIS[s.basis] ?? s.basis}</span></td>
                        <td className={TDR}>{fmtMicroUsd(s.costMicro)}</td>
                        <td className={TDR}>{s.events.toLocaleString('en-US')}</td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
                <p className="mt-2 text-xs text-text-secondary">
                  Provider-reported and invoiced rows are measured by the provider. Estimated rows are computed by Vireek (for example from token counts or list-price rates) and can differ from the provider invoice; reconcile on /staff/margins. Revenue is never measured here: it is list-price MRR, or an estimate from the plan list price where marked.
                </p>
              </>
            )}
          </Section>
        </>
      )}
    </main>
  );
}
