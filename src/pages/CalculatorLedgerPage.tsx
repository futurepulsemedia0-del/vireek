import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Check, Download, Link2, RotateCcw } from 'lucide-react';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { CookieConsent } from '@/components/CookieConsent';
import { BackButton } from '@/components/ui/BackButton';
import { NumberField } from '@/components/calculator/NumberField';
import { useSEO } from '@/lib/seo';
import { formatCurrency, formatNumber } from '@/lib/format';
import { downloadEstimateRoiCalculatorPdf, downloadRoiCalculatorPdf } from '@/lib/pdf';
import {
  ESTIMATE_RECOVERY_RATE, FIELDS, atRiskResult, coldEstimateResult, initialValues, missedCallResult,
  normalizeCalls, readQuery, writeQuery, type AllValues, type Field, type Tool,
} from '@/lib/revenueCalc';

const money = (n: number) => formatCurrency(n, 'USD', { minimumFractionDigits: 0, maximumFractionDigits: 0 }, 'en');
const count = (n: number) => formatNumber(n, { maximumFractionDigits: 1 }, 'en');

const TOOLS: Array<{ id: Tool; name: string; title: string; caption: string }> = [
  { id: 'calls', name: 'Missed calls', title: 'Missed calls, in dollars.', caption: 'a year at stake, on the numbers below' },
  { id: 'estimates', name: 'Cold estimates', title: 'Quiet estimates, in dollars.', caption: 'a year that follow-up could win back' },
  { id: 'risk', name: 'Revenue at risk', title: 'Money waiting on you.', caption: 'quoted or billed, and not yet collected' },
];

const QUESTIONS = [
  { q: 'Is this a forecast?', a: 'No. It is arithmetic on the figures you enter. It shows the size of the gap, not a promise about how much of it any tool will close.' },
  { q: 'Where do I find my missed calls?', a: 'Your phone provider’s call log is the best source. Count a normal week, including evenings and weekends, rather than your busiest one.' },
  { q: 'What close rate should I use?', a: 'Start below the rate you get on answered calls. Some missed callers were never going to book, and some will ring back without any help.' },
  { q: 'Why is revenue at risk not shown per year?', a: 'It counts estimates and invoices that exist today. Multiplying a snapshot by twelve would describe money that has not been quoted yet.' },
];

const action =
  'focus-ring inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-border px-5 text-base text-text-primary hover:border-accent';

export function CalculatorLedgerPage() {
  useSEO({
    title: 'Missed Call Revenue Calculator | Vireek',
    description:
      'Work out what missed calls, unanswered estimates and overdue invoices are worth to your home service business, with every formula shown.',
    canonical: 'https://vireek.com/calculator',
  });

  const { search } = useLocation();
  const [state, setState] = useState(() => readQuery(search));
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle');
  const { tool, values } = state;

  useEffect(() => {
    if (search) setState(readQuery(search));
  }, [search]);

  useEffect(() => {
    if (copy === 'idle') return;
    const timer = window.setTimeout(() => setCopy('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [copy]);

  const set = <T extends Tool>(t: T, key: keyof AllValues[T], value: number) =>
    setState((prev) => {
      const next = { ...prev.values[t], [key]: value } as AllValues[T];
      const fixed = t === 'calls' ? normalizeCalls(next as AllValues['calls']) : next;
      return { ...prev, values: { ...prev.values, [t]: fixed } };
    });

  const calls = missedCallResult(values.calls);
  const cold = coldEstimateResult(values.estimates);
  const risk = atRiskResult(values.risk);
  const current = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];
  const headline = tool === 'calls' ? calls.annual : tool === 'estimates' ? cold.annual : risk.total;
  const monthly = tool === 'calls' ? calls.monthly : tool === 'estimates' ? cold.monthly : null;

  const rows: Array<[string, string]> =
    tool === 'calls'
      ? [['Missed calls per month', count(calls.missedPerMonth)], ['Jobs at stake per month', count(calls.jobsPerMonth)], ['Value per month', money(calls.monthly)]]
      : tool === 'estimates'
        ? [['Cold estimates per month', count(cold.coldPerMonth)], ['Jobs to win back per month', count(cold.jobsPerMonth)], ['Value per month', money(cold.monthly)], ['Per technician per year', money(cold.perTechnician)]]
        : [['Waiting estimates', money(risk.estimates)], ['Overdue invoices', money(risk.invoices)], ['Total today', money(risk.total)]];

  const c = values.calls;
  const e = values.estimates;
  const r = values.risk;
  const formula =
    tool === 'calls'
      ? [`${c.missedPerWeek} missed × 52 ÷ 12 = ${count(calls.missedPerMonth)} calls a month`, `${count(calls.missedPerMonth)} × ${c.closeRate}% × ${money(c.jobValue)} = ${money(calls.monthly)}`, `${money(calls.monthly)} × 12 = ${money(calls.annual)}`]
      : tool === 'estimates'
        ? [`${e.monthlyEstimates} estimates × ${e.coldRate}% = ${count(cold.coldPerMonth)} cold a month`, `${count(cold.coldPerMonth)} × ${ESTIMATE_RECOVERY_RATE * 100}% we assume winnable × ${money(e.avgTicket)} = ${money(cold.monthly)}`, `${money(cold.monthly)} × 12 = ${money(cold.annual)}`]
        : [`${r.openEstimates} × ${money(r.estimateValue)} = ${money(risk.estimates)}`, `${r.overdueInvoices} × ${money(r.invoiceValue)} = ${money(risk.invoices)}`, `${money(risk.estimates)} + ${money(risk.invoices)} = ${money(risk.total)}`];

  const renderFields = <T extends Tool>(t: T) =>
    Object.entries<Field>(FIELDS[t]).map(([key, field]) => (
      <NumberField
        key={`${t}-${key}`}
        field={field}
        value={(values[t] as Record<string, number>)[key]}
        max={t === 'calls' && key === 'missedPerWeek' ? Math.min(field.max, values.calls.callsPerWeek) : field.max}
        onChange={(v) => set(t, key as keyof AllValues[T], v)}
      />
    ));

  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/calculator${writeQuery(tool, values)}`);
      setCopy('copied');
    } catch {
      setCopy('failed');
    }
  };

  const download = () => {
    if (tool === 'calls') {
      // The PDF prints whole jobs, so round here and keep the opportunity consistent with it.
      const recoveredJobs = Math.round(calls.jobsPerMonth);
      downloadRoiCalculatorPdf(c, { monthlyLoss: calls.monthly, annualLoss: calls.annual, recoveredJobs, monthlyOpportunity: recoveredJobs * c.jobValue });
    } else if (tool === 'estimates') {
      const recoveredJobsPerMonth = Math.round(cold.jobsPerMonth);
      downloadEstimateRoiCalculatorPdf(e, { monthlyLoss: cold.monthly, annualLoss: cold.annual, recoveredJobsPerMonth, monthlyOpportunity: recoveredJobsPerMonth * e.avgTicket, perTechAnnual: cold.perTechnician });
    }
  };

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary">
        <section className="dark bg-bg-primary pb-24 pt-28 text-text-primary sm:pt-32">
          <div className="mx-auto max-w-6xl px-4 sm:px-8">
            <BackButton />
            <div role="group" aria-label="Choose a calculator" className="mt-8 flex flex-wrap gap-2">
              {TOOLS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tool === t.id}
                  onClick={() => setState((prev) => ({ ...prev, tool: t.id }))}
                  className="focus-ring min-h-touch rounded-full border border-border px-5 text-sm text-text-primary aria-pressed:border-text-primary aria-pressed:bg-text-primary aria-pressed:text-bg-primary"
                >
                  {t.name}
                </button>
              ))}
            </div>
            <h1 className="mt-8 text-balance text-display-xl text-text-primary">{current.title}</h1>
            <p role="status" aria-atomic="true" className="mt-4">
              <span className="block break-words text-display-2xl font-semibold tabular-nums">{money(headline)}</span>
              <span className="mt-2 block text-copy-lg text-text-secondary">{current.caption}</span>
            </p>
          </div>
        </section>

        <div className="relative mx-auto -mt-12 grid max-w-6xl gap-6 px-4 sm:px-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <section aria-labelledby="calc-inputs" className="rounded-overlay border border-border bg-bg-secondary p-6 sm:p-9">
            <div className="flex items-center justify-between gap-4">
              <h2 id="calc-inputs" className="text-2xl text-text-primary">Your numbers</h2>
              <button
                type="button"
                onClick={() => setState((prev) => ({ ...prev, values: { ...prev.values, [tool]: initialValues(tool) } }))}
                className="focus-ring inline-flex min-h-touch items-center gap-2 rounded-full px-3 text-sm text-text-secondary hover:text-text-primary"
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                Reset
              </button>
            </div>
            <div className="mt-6 space-y-7">{renderFields(tool)}</div>
          </section>

          <section aria-labelledby="calc-breakdown" className="rounded-overlay border border-border bg-bg-secondary p-6 sm:p-9">
            <h2 id="calc-breakdown" className="text-2xl text-text-primary">The breakdown</h2>
            <dl className="mt-4">
              {rows.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 border-b border-border py-3">
                  <dt className="text-text-secondary">{label}</dt>
                  <dd className="font-semibold tabular-nums text-text-primary">{value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-6 text-base font-semibold text-text-primary">How this is calculated</h3>
            <ul className="mt-2 space-y-1 text-sm text-text-secondary">
              {formula.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <div className="mt-6 space-y-3">
              <Link to="/pricing" className="focus-ring inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-5 font-medium text-on-accent hover:bg-accent-hover">
                See plans
              </Link>
              {tool !== 'risk' && (
                <button type="button" onClick={download} className={action}>
                  <Download aria-hidden="true" className="h-4 w-4" />
                  Download PDF report
                </button>
              )}
              <button type="button" onClick={share} className={action}>
                {copy === 'copied' ? <Check aria-hidden="true" className="h-4 w-4" /> : <Link2 aria-hidden="true" className="h-4 w-4" />}
                {copy === 'copied' ? 'Link copied' : 'Copy link to these numbers'}
              </button>
              {copy === 'failed' && <p role="alert" className="text-sm text-text-secondary">Copying is blocked in this browser.</p>}
            </div>
          </section>
        </div>

        {monthly !== null && (
          <section aria-labelledby="calc-year" className="mx-auto mt-6 max-w-6xl px-4 sm:px-8">
            <div className="rounded-overlay border border-border bg-bg-secondary p-6 sm:p-9">
              <h2 id="calc-year" className="text-2xl text-text-primary">How it adds up over a year</h2>
              <div role="img" aria-label={`Running total from ${money(monthly)} after one month to ${money(monthly * 12)} after twelve`} className="mt-6 flex h-48 items-end gap-1 sm:gap-2">
                {Array.from({ length: 12 }, (_, i) => (
                  <div key={i} className={`flex-1 rounded-t-sm ${i === 11 ? 'bg-text-primary' : 'bg-accent-subtle-border'}`} style={{ height: `${((i + 1) / 12) * 100}%` }} />
                ))}
              </div>
              <div className="mt-2 flex justify-between gap-4 text-sm text-text-secondary">
                <span>Month 1: {money(monthly)}</span>
                <span>Month 12: {money(monthly * 12)}</span>
              </div>
            </div>
          </section>
        )}

        <section aria-labelledby="calc-questions" className="mx-auto max-w-3xl px-5 py-16 sm:py-20">
          <h2 id="calc-questions" className="text-display-lg text-text-primary">Reading your result</h2>
          <div className="mt-6 divide-y divide-border border-y border-border">
            {QUESTIONS.map((item) => (
              <details key={item.q} className="py-4">
                <summary className="focus-ring min-h-touch cursor-pointer rounded-control py-2 text-lg text-text-primary">{item.q}</summary>
                <p className="mt-2 max-w-prose text-text-secondary">{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-8">
          <div className="dark rounded-overlay bg-bg-primary px-6 py-14 text-center text-text-primary">
            <h2 className="text-display-lg text-text-primary">Give those calls somewhere to go</h2>
            <p className="mx-auto mt-4 max-w-xl text-copy-lg text-text-secondary">
              Put Vireek on your line and watch how calls are answered and followed up.
            </p>
            <Link to="/login" className="focus-ring mt-8 inline-flex min-h-12 items-center rounded-full bg-accent px-7 font-medium text-on-accent hover:bg-accent-hover">
              Start free trial
            </Link>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
