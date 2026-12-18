import { useEffect, useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { CALCULATOR_DEFAULTS, calculateMissedCallCost, type MissedCallInputs } from '@/lib/missedCallMath';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { container, eyebrow, h2, panel, textLink } from './sectionStyles';

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const usdShort = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US');
const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

/** Eases the displayed number toward `target`; jumps straight there under reduced motion. */
function useCountUp(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    const from = v;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 700);
      setV(from + (target - from) * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, reduced]);
  return v;
}

function Slider({ label, value, min, max, step, onChange, format }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium leading-snug text-text-primary">{label}</label>
        <output htmlFor={id} className="font-display text-lg font-semibold tabular-nums tracking-tight text-text-primary">{format(value)}</output>
      </div>
      {/* 44px touch target on touch layouts, compact from lg (pointer devices). */}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="block h-11 w-full cursor-pointer accent-accent lg:h-8"
      />
    </div>
  );
}

/**
 * Replaces CostOfMissedCalls on the homepage. Same tested formula (missedCallMath.ts), no invented benchmarks:
 * the chart is the honest consequence of the maths — the same monthly loss, stacking up month after month.
 *
 * Compact layout: header row, one two-zone panel (inputs 2x2 + formula strip | result + chart) and ONE footer row
 * for CTA + disclaimer. On phones the result comes first so it stays in view while the sliders are moved.
 */
export function CostOfSilence() {
  const reduced = usePrefersReducedMotion();
  const [inputs, setInputs] = useState<MissedCallInputs>(CALCULATOR_DEFAULTS);
  const set = <K extends keyof MissedCallInputs>(k: K) => (v: number) => setInputs((p) => ({ ...p, [k]: v }));
  const r = calculateMissedCallCost(inputs);
  const shown = useCountUp(r.annualRevenueAtStake, reduced);
  const hasLoss = r.annualRevenueAtStake > 0;
  const steps = [
    { label: 'Missed calls a month', how: `${inputs.callsPerWeek} a week × ${inputs.missedPercent}% × 52 ÷ 12`, value: num(r.missedPerMonth) },
    { label: 'Jobs never booked', how: `${num(r.missedPerMonth)} calls × ${inputs.bookRatePercent}%`, value: num(r.bookedJobsPerMonth) },
    { label: 'Revenue at stake a month', how: `${num(r.bookedJobsPerMonth)} jobs × ${usd(inputs.jobValue)}`, value: usd(r.monthlyRevenueAtStake) },
  ];

  return (
    <section id="calculator" aria-labelledby="cost-heading" className="py-12 sm:py-16">
      <div className={container}>
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-10">
          <div>
            <p className={eyebrow}>The cost of silence</p>
            <h2 id="cost-heading" className={h2}>Every unanswered ring has a price.</h2>
          </div>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-text-secondary lg:mt-0 lg:max-w-md">
            Callers who reach voicemail usually call the next company on the list. Move the sliders to your own numbers
            and watch what that adds up to over a year.
          </p>
        </div>

        <div className={`${panel} mt-6 grid overflow-hidden sm:mt-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          {/* Inputs + formula. Second on phones, left on desktop. */}
          <div className="order-2 flex min-w-0 flex-col gap-4 p-4 sm:p-5 lg:order-1 lg:gap-5 lg:p-6">
            <p className="text-base font-semibold text-text-primary">Your numbers</p>
            <div className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:gap-y-3">
              <Slider label="Calls per week" value={inputs.callsPerWeek} min={10} max={200} step={5} onChange={set('callsPerWeek')} format={(v) => `${v}`} />
              <Slider label="Share you miss" value={inputs.missedPercent} min={0} max={80} step={5} onChange={set('missedPercent')} format={(v) => `${v}%`} />
              <Slider label="Missed callers who would have booked" value={inputs.bookRatePercent} min={5} max={80} step={5} onChange={set('bookRatePercent')} format={(v) => `${v}%`} />
              <Slider label="Average job value" value={inputs.jobValue} min={50} max={2000} step={25} onChange={set('jobValue')} format={usd} />
            </div>

            <div className="border-t border-border pt-3 lg:mt-auto">
              <p className="text-sm font-semibold text-text-primary">How this is calculated</p>
              <dl className="mt-1 divide-y divide-border sm:mt-2 sm:grid sm:grid-cols-3 sm:gap-x-5 sm:divide-y-0">
                {steps.map((s) => (
                  <div key={s.label} className="flex items-center justify-between gap-4 py-2 sm:block sm:py-0">
                    <dt className="min-w-0 text-sm font-medium text-text-primary">
                      {s.label}
                      <span className="mt-0.5 block text-xs font-normal tabular-nums text-text-secondary">{s.how}</span>
                    </dt>
                    <dd className="text-base font-semibold tabular-nums text-text-primary sm:mt-1 sm:text-lg">{s.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          {/* Result + chart. First on phones (stays visible while sliding), right on desktop. */}
          <div className="order-1 flex min-w-0 flex-col gap-3 border-b border-border bg-bg-tertiary p-4 sm:p-5 lg:order-2 lg:gap-4 lg:border-b-0 lg:border-s lg:p-6">
            <div>
              <p className="text-sm font-semibold text-text-primary">Revenue at stake each year</p>
              <p className="mt-1 font-display text-4xl font-semibold leading-none tracking-tightest tabular-nums text-text-primary sm:text-5xl" aria-hidden="true">
                {usd(shown)}
              </p>
              <p className="sr-only" aria-live="polite" aria-atomic="true">{usd(r.annualRevenueAtStake)} a year</p>
            </div>

            <figure aria-label="Revenue at stake building up month by month" className="flex flex-1 flex-col">
              <div className="flex h-28 gap-1 border-b border-border sm:h-32 sm:gap-2 lg:h-36" aria-hidden="true">
                {MONTHS.map((month) => {
                  const height = hasLoss ? `${(month / 12) * 78}%` : '4px';
                  const quarter = month % 3 === 0;
                  return (
                    <div key={month} className="relative flex-1">
                      <div
                        className={`absolute inset-x-0 bottom-0 rounded-t-md transition-[height] duration-slow ease-out-expo motion-reduce:transition-none ${quarter ? 'bg-accent' : 'bg-accent/40'}`}
                        style={{ height }}
                      />
                      {quarter && hasLoss && (
                        <span className="absolute inset-x-0 mb-1 flex justify-center whitespace-nowrap text-xs font-semibold tabular-nums text-text-primary" style={{ bottom: height }}>
                          {usdShort.format(r.monthlyRevenueAtStake * month)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 flex gap-1 text-xs tabular-nums text-text-secondary sm:gap-2" aria-hidden="true">
                {MONTHS.map((month) => <span key={month} className="flex-1 text-center">{month}</span>)}
              </div>
              <figcaption className="mt-1.5 text-xs text-text-secondary">Running total by month, at your numbers.</figcaption>
            </figure>
          </div>

          {/* One footer row: actions + disclaimer. */}
          <div className="order-3 flex flex-col gap-3 border-t border-border p-4 sm:p-5 lg:col-span-2 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:px-6 lg:py-4">
            <p className="order-last max-w-2xl text-xs leading-relaxed text-text-secondary lg:order-first">
              This is an estimate from the numbers you entered, not a promise of results. Sarah can only recover the calls she is able to answer and book.
            </p>
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
              <ButtonLink to="/signup" size="md" className="w-full sm:order-2 sm:w-auto" onClick={() => trackHomeCta('calculator_primary')}>
                Start free trial
                <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
              </ButtonLink>
              <Link to="/calculator" className={`${textLink} justify-center sm:order-1 sm:justify-start`} onClick={() => trackHomeCta('calculator_full')}>
                Open the full calculator
                <ArrowRight size={16} aria-hidden="true" className="rtl:-scale-x-100" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
