/**
 * Staff — Results Plan economics (mounted inside /staff/results-plan, which is already wrapped in <StaffRoute>).
 * Per customer and outcome: billed vs MODELLED cost-to-serve, dispute rate, cap/guarantee hits, margin,
 * and a flat-plan counterfactual. All maths lives in supabase/functions/_shared/results-plan/economics.ts.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { currentMonth, formatMoney, staffEconomics } from '@/lib/resultsPlanApi';
import {
  MIN_SAMPLE_JOBS, buildEconomics, isMonth, monthsBetween, summarizeEconomics,
  type AccountEconomics, type Counterfactual, type EconomicsAccountInput, type EconomicsRowInput, type OutcomeEconomics,
} from '../../../../supabase/functions/_shared/results-plan/economics';

type Load = (from: string, to: string) => Promise<{ accounts: EconomicsAccountInput[]; rows: EconomicsRowInput[] }>;

const INSUFFICIENT = 'Pilot data insufficient';
const MAX_MONTHS = 24;

function shiftMonth(m: string, delta: number): string {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}
const pct = (n: number | null): string => (n === null ? '—' : `${n.toFixed(1)}%`);
const rate = (n: number): string => `${(n * 100).toFixed(1)}%`;

function blockText(b: 'insufficient_sample' | 'non_usd' | null, served: number): string {
  if (b === 'non_usd') return 'Cost model is USD only';
  return `${INSUFFICIENT} (${served} of ${MIN_SAMPLE_JOBS} served jobs)`;
}

function CounterfactualLine({ cf, currency }: { cf: Counterfactual; currency: string }) {
  if (!cf.available) {
    const why: Record<string, string> = {
      no_flat_price: 'No flat-plan price on file for this account.',
      no_active_months: 'No active months in this window.',
      insufficient_sample: `${INSUFFICIENT}.`,
      non_usd: 'Cost model is USD only.',
    };
    return <p className="text-xs text-text-secondary">Flat-plan comparison unavailable: {why[cf.reason]}</p>;
  }
  const abs = formatMoney(Math.abs(cf.marginDeltaCents), currency);
  const verdict = cf.verdict === 'even' ? 'Same margin as the flat plan' : cf.verdict === 'results_better' ? `Results Plan earned ${abs} more margin than the flat plan would have` : `Flat plan would have earned ${abs} more margin`;
  return (
    <p className="text-xs text-text-primary">
      <strong>{verdict}.</strong>{' '}
      <span className="text-text-secondary">
        Flat revenue {formatMoney(cf.flatRevenueCents, currency)}, est. flat margin {formatMoney(cf.flatMarginCents, currency)}; revenue difference {formatMoney(cf.revenueDeltaCents, currency)}.
      </span>
    </p>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="text-sm font-semibold text-text-primary">{value}</dd>
    </div>
  );
}

function capText(o: Pick<OutcomeEconomics, 'monthlyCapHits' | 'flatCapHits' | 'guaranteeCapHits' | 'capHits' | 'waivedCents'>, currency: string): string {
  return o.capHits === 0 ? '0' : `${o.capHits} (monthly ${o.monthlyCapHits}, flat ${o.flatCapHits}, guarantee ${o.guaranteeCapHits}) · ${formatMoney(o.waivedCents, currency)} waived`;
}

function AccountCard({ a }: { a: AccountEconomics }) {
  const m = (c: number) => formatMoney(c, a.currency);
  const e = a.estimates;
  return (
    <Card interactive={false} padding="md" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-semibold text-text-primary">{a.name}</h3>
        <p className="text-xs text-text-secondary">{a.status} · {a.activeMonths.length} active month(s) · {a.currency}</p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Served jobs" value={String(a.jobsServed)} />
        <Stat label="Billed (gross)" value={m(a.grossBilledCents)} />
        <Stat label="Credits" value={m(a.creditedCents)} />
        <Stat label="Net revenue incl. fixed fees" value={m(a.totalRevenueCents)} />
        {e ? (
          <>
            <Stat label="Est. cost-to-serve" value={m(e.costCents)} />
            <Stat label="Est. margin" value={`${m(e.marginCents)} (${pct(e.marginPct)})`} />
            <Stat label="Dispute rate" value={rate(e.disputeRate)} />
          </>
        ) : null}
        <Stat label="Cap / guarantee hits" value={capText(a, a.currency)} />
      </dl>
      {!e ? <p role="status" className="text-sm font-semibold text-text-primary">{blockText(a.estimateBlock, a.jobsServed)}</p> : null}
      <CounterfactualLine cf={a.counterfactual} currency={a.currency} />
      {a.outcomes.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm text-text-primary">
            <caption className="sr-only">Outcomes for {a.name}</caption>
            <thead>
              <tr className="text-text-secondary">
                <th scope="col" className="p-2 text-start">Outcome</th>
                <th scope="col" className="p-2 text-end">Jobs</th>
                <th scope="col" className="p-2 text-end">Billed</th>
                <th scope="col" className="p-2 text-end">Credits</th>
                <th scope="col" className="p-2 text-end">Est. margin</th>
                <th scope="col" className="p-2 text-end">Dispute rate</th>
                <th scope="col" className="p-2 text-start">Cap hits</th>
              </tr>
            </thead>
            <tbody>
              {a.outcomes.map((o) => (
                <tr key={o.outcome} className="border-t border-border">
                  <th scope="row" className="p-2 text-start font-normal">{o.outcome}</th>
                  <td className="p-2 text-end">{o.jobsServed}</td>
                  <td className="p-2 text-end">{m(o.grossBilledCents)}</td>
                  <td className="p-2 text-end">{m(o.creditedCents)}</td>
                  {o.estimates ? (
                    <>
                      <td className="p-2 text-end">{m(o.estimates.marginCents)} ({pct(o.estimates.marginPct)})</td>
                      <td className="p-2 text-end">{rate(o.estimates.disputeRate)}</td>
                    </>
                  ) : (
                    <td className="p-2 text-end text-text-secondary" colSpan={2}>{blockText(o.estimateBlock, o.jobsServed)}</td>
                  )}
                  <td className="p-2 text-start">{capText(o, a.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-text-secondary">No charges in this window.</p>
      )}
    </Card>
  );
}

export function EconomicsSection({ load = staffEconomics, now = new Date() }: { load?: Load; now?: Date }) {
  const initialTo = currentMonth();
  const [from, setFrom] = useState(shiftMonth(initialTo, -2));
  const [to, setTo] = useState(initialTo);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [data, setData] = useState<{ accounts: EconomicsAccountInput[]; rows: EconomicsRowInput[] }>({ accounts: [], rows: [] });

  const rangeError = useMemo(() => {
    if (!isMonth(from) || !isMonth(to)) return 'Use YYYY-MM for both months.';
    const n = monthsBetween(from, to).length;
    if (n === 0) return 'The start month must not be after the end month.';
    if (n > MAX_MONTHS) return `Choose at most ${MAX_MONTHS} months.`;
    return null;
  }, [from, to]);

  const fetchData = useCallback(async () => {
    if (rangeError) return;
    setState('loading');
    try {
      setData(await load(from, to));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [from, to, load, rangeError]);
  useEffect(() => { void fetchData(); }, [fetchData]);

  const list = useMemo(() => (rangeError ? [] : buildEconomics({ accounts: data.accounts, rows: data.rows, from, to, now })), [data, from, to, now, rangeError]);
  const summary = useMemo(() => summarizeEconomics(list), [list]);

  return (
    <section aria-labelledby="s-economics" className="space-y-4">
      <div className="space-y-2">
        <h2 id="s-economics" className="text-lg font-semibold text-text-primary">Economics by customer and outcome</h2>
        <p className="text-sm text-text-secondary">
          Cost-to-serve is MODELLED from placeholder unit costs (TODO(owner): calibrate), not measured. “Outcome” is the charge job type. The flat-plan comparison prices the same jobs on the customer’s flat plan.
          Margins, rates and comparisons appear only from {MIN_SAMPLE_JOBS} served jobs; below that the pilot data is insufficient.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-text-primary">From <input className="focus-ring ms-2 w-28 rounded-lg border border-border bg-bg-secondary px-2 py-1" value={from} onChange={(e: { target: { value: string } }) => setFrom(e.target.value)} inputMode="numeric" aria-invalid={rangeError ? true : undefined} /></label>
          <label className="text-sm text-text-primary">To <input className="focus-ring ms-2 w-28 rounded-lg border border-border bg-bg-secondary px-2 py-1" value={to} onChange={(e: { target: { value: string } }) => setTo(e.target.value)} inputMode="numeric" aria-invalid={rangeError ? true : undefined} /></label>
        </div>
        {rangeError ? <p role="alert" className="text-sm text-danger">{rangeError}</p> : null}
      </div>

      {rangeError ? null : state === 'loading' ? (
        <p role="status" className="text-sm text-text-secondary">Loading economics…</p>
      ) : state === 'error' ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-danger">Could not load economics.</p>
          <Button size="xs" variant="secondary" onClick={() => void fetchData()}>Retry</Button>
        </div>
      ) : list.length === 0 ? (
        <p className="text-sm text-text-secondary">No Results Plan accounts or charges in this window.</p>
      ) : (
        <>
          <p className="text-sm text-text-primary">
            {summary.accounts} account(s) · {summary.jobsServed} served jobs
            {summary.currency ? ` · billed ${formatMoney(summary.grossBilledCents, summary.currency)} · credits ${formatMoney(summary.creditedCents, summary.currency)} · revenue ${formatMoney(summary.totalRevenueCents, summary.currency)}` : ' · money totals hidden (mixed currencies)'}
            {summary.insufficientAccounts > 0 ? ` · ${summary.insufficientAccounts} with insufficient pilot data` : ''}
          </p>
          <div className="space-y-4">{list.map((a) => <AccountCard key={a.userId} a={a} />)}</div>
        </>
      )}
    </section>
  );
}
