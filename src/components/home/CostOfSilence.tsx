import { useEffect, useId, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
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
/** Tallest bar as a share of the chart height; leaves room above it for the quarter labels. */
const BAR_MAX = 0.72;

/** Eases the displayed number toward `target`; jumps straight there under reduced motion. */
function useCountUp(target: number, reduced: boolean) {
  const [v, setV] = useState(target);
  useEffect(() => {
    if (reduced) { setV(target); return; }
    const from = v;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / 500);
      setV(from + (target - from) * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, reduced]);
  return v;
}

/** `short` is the label on phones (two sliders per row); `label` is the full wording from sm up. */
function Slider({ label, short, value, min, max, step, onChange, format }: {
  label: string; short: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium leading-tight text-text-primary sm:text-sm">
          <span className="sm:hidden">{short}</span>
          <span className="hidden sm:inline">{label}</span>
        </label>
        <output htmlFor={id} className="font-display text-base font-semibold tabular-nums tracking-tight text-text-primary sm:text-lg">{format(value)}</output>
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

type Step = { label: string; how: string; value: string };

function Steps({ steps }: { steps: readonly Step[] }) {
  return (
    <dl className="divide-y divide-border sm:grid sm:grid-cols-3 sm:gap-x-5 sm:divide-y-0">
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
  );
}

/**
 * Replaces CostOfMissedCalls on the homepage. Same tested formula (missedCallMath.ts), no invented benchmarks:
 * the chart is the honest consequence of the maths — the same monthly loss, stacking up month after month.
 *
 * Phones: result first, then the four sliders two per row, so the number and the sliders are on screen together.
 * The step-by-step formula is one tap away. Footer: both actions on one row. From sm up the formula is always shown.
 */
export function CostOfSilence() {
  const reduced = usePrefersReducedMotion();
  const [inputs, setInputs] = useState<MissedCallInputs>(CALCULATOR_DEFAULTS);
  const set = <K extends keyof MissedCallInputs>(k: K) => (v: number) => setInputs((p) => ({ ...p, [k]: v }));
  const r = calculateMissedCallCost(inputs);
  const shown = useCountUp(r.annualRevenueAtStake, reduced);
  const hasLoss = r.annualRevenueAtStake > 0;
  const steps: Step[] = [
    { label: 'Missed calls a month', how: `${inputs.callsPerWeek} a week × ${inputs.missedPercent}% × 52 ÷ 12`, value: num(r.missedPerMonth) },
    { label: 'Jobs never booked', how: `${num(r.missedPerMonth)} calls × ${inputs.bookRatePercent}%`, value: num(r.bookedJobsPerMonth) },
    { label: 'Revenue at stake a month', how: `${num(r.bookedJobsPerMonth)} jobs × ${usd(inputs.jobValue)}`, value: usd(r.monthlyRevenueAtStake) },
  ];

  return (
    <section id="calculator" aria-labelledby="cost-heading" className="py-8 sm:py-14 lg:py-16">
      <div className={container}>
        <div className="lg:flex lg:items-end lg:justify-between lg:gap-10">
          <div>
            <p className={eyebrow}>The cost of silence</p>
            <h2 id="cost-heading" className={h2}>Every unanswered ring has a price.</h2>
          </div>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-text-secondary sm:mt-3 sm:text-base lg:mt-0 lg:max-w-md">
            Callers who reach voicemail usually call the next company on the list. Move the sliders to your own numbers
            and watch what that adds up to over a year.
          </p>
        </div>

        <div className={`${panel} mt-5 grid overflow-hidden sm:mt-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]`}>
          {/* Inputs + formula. Second on phones, left on desktop. */}
          <div className="order-2 flex min-w-0 flex-col gap-2 p-4 sm:gap-4 sm:p-5 lg:order-1 lg:gap-5 lg:p-6">
            <p className="text-sm font-semibold text-text-primary sm:text-base">Your numbers</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-0 sm:gap-x-8 lg:gap-y-3">
              <Slider label="Calls per week" short="Calls per week" value={inputs.callsPerWeek} min={10} max={200} step={5} onChange={set('callsPerWeek')} format={(v) => `${v}`} />
              <Slider label="Share you miss" short="Share you miss" value={inputs.missedPercent} min={0} max={80} step={5} onChange={set('missedPercent')} format={(v) => `${v}%`} />
              <Slider label="Missed callers who would have booked" short="Would have booked" value={inputs.bookRatePercent} min={5} max={80} step={5} onChange={set('bookRatePercent')} format={(v) => `${v}%`} />
              <Slider label="Average job value" short="Average job value" value={inputs.jobValue} min={50} max={2000} step={25} onChange={set('jobValue')} format={usd} />
            </div>

            {/* Phones: the formula folds away. */}
            <details className="group border-t border-border sm:hidden">
              <summary className="focus-ring flex min-h-[44px] cursor-pointer list-none items-center justify-between rounded-lg text-sm font-semibold text-text-primary [&::-webkit-details-marker]:hidden">
                How this is calculated
                <ChevronDown aria-hidden="true" size={16} className="transition-transform duration-base group-open:rotate-180 motion-reduce:transition-none" />
              </summary>
              <Steps steps={steps} />
            </details>

            {/* Tablet and up: always shown. */}
            <div className="hidden border-t border-border pt-3 sm:block lg:mt-auto">
              <p className="text-sm font-semibold text-text-primary">How this is calculated</p>
              <div className="mt-2">
                <Steps steps={steps} />
              </div>
            </div>
          </div>

          {/* Result + chart. First on phones (stays visible while sliding), right on desktop. */}
          <div className="order-1 flex min-w-0 flex-col gap-2 border-b border-border bg-bg-tertiary p-4 sm:gap-3 sm:p-5 lg:order-2 lg:gap-4 lg:border-b-0 lg:border-s lg:p-6">
            <div>
              <p className="text-xs font-semibold text-text-primary sm:text-sm">Revenue at stake each year</p>
              <p className="mt-1 font-display text-4xl font-semibold leading-none tracking-tightest tabular-nums text-text-primary sm:text-5xl" aria-hidden="true">
                {usd(shown)}
              </p>
              <p className="sr-only" aria-live="polite" aria-atomic="true">{usd(r.annualRevenueAtStake)} a year</p>
              <p className="mt-1.5 text-xs tabular-nums text-text-secondary sm:hidden">
                {usd(r.monthlyRevenueAtStake)} a month, adding up over 12 months.
              </p>
            </div>

            <figure aria-label="Revenue at stake building up month by month" className="flex flex-1 flex-col">
              <div className="flex h-24 gap-1 border-b border-border sm:h-32 sm:gap-2 lg:h-36" aria-hidden="true">
                {MONTHS.map((month) => {
                  const frac = hasLoss ? (month / 12) * BAR_MAX : 0.04;
                  const quarter = month % 3 === 0;
                  return (
                    <div key={month} className="relative flex-1">
                      <div
                        className={`absolute inset-x-0 bottom-0 h-full origin-bottom rounded-t-sm transition-transform duration-slow ease-out-expo motion-reduce:transition-none ${quarter ? 'bg-accent' : 'bg-accent/40'}`}
                        style={{ transform: `scaleY(${frac})` }}
                      />
                      {quarter && hasLoss && (
                        <span
                          className="absolute inset-x-0 mb-1 flex justify-center whitespace-nowrap text-[11px] font-semibold tabular-nums text-text-primary transition-[bottom] duration-slow ease-out-expo motion-reduce:transition-none sm:text-xs"
                          style={{ bottom: `${frac * 100}%` }}
                        >
                          {usdShort.format(r.monthlyRevenueAtStake * month)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex gap-1 text-[11px] tabular-nums text-text-secondary sm:gap-2 sm:text-xs" aria-hidden="true">
                {MONTHS.map((month) => <span key={month} className="flex-1 text-center">{month}</span>)}
              </div>
              <figcaption className="mt-1.5 hidden text-xs text-text-secondary sm:block">Running total by month, at your numbers.</figcaption>
            </figure>
          </div>

          {/* One footer row: actions + disclaimer. */}
          <div className="order-3 flex flex-col gap-2.5 border-t border-border p-4 sm:gap-3 sm:p-5 lg:col-span-2 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:px-6 lg:py-4">
            <p className="order-last max-w-2xl text-[11px] leading-snug text-text-secondary sm:text-xs sm:leading-relaxed lg:order-first">
              This is an estimate from the numbers you entered, not a promise of results. Sarah can only recover the calls she is able to answer and book.
            </p>
            <div className="grid grid-cols-[1.2fr_1fr] gap-2 sm:flex sm:items-center sm:gap-5">
              <ButtonLink to="/signup" size="md" className="w-full sm:order-2 sm:w-auto" onClick={() => trackHomeCta('calculator_primary')}>
                Start free trial
                <ArrowRight size={18} aria-hidden="true" className="hidden rtl:-scale-x-100 sm:block" />
              </ButtonLink>
              <Link
                to="/calculator"
                className={`${textLink} no-underline sm:underline justify-center rounded-lg border border-border px-3 text-center leading-tight hover:bg-bg-tertiary sm:order-1 sm:justify-start sm:rounded-none sm:border-0 sm:px-0 sm:text-start sm:hover:bg-transparent`}
                onClick={() => trackHomeCta('calculator_full')}
              >
                <span className="sm:hidden">Full calculator</span>
                <span className="hidden sm:inline">Open the full calculator</span>
                <ArrowRight size={16} aria-hidden="true" className="hidden rtl:-scale-x-100 sm:block" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
