import { useEffect, useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { CALCULATOR_DEFAULTS, calculateMissedCallCost, type MissedCallInputs } from '@/lib/missedCallMath';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { usePrefersReducedMotion } from '@/lib/usePrefersReducedMotion';
import { container, eyebrow, h2, lead, panel, sectionY } from './sectionStyles';

const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const num = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-US');
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'] as const;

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
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-text-primary">{label}</label>
        <output htmlFor={id} className="font-display text-2xl font-semibold tracking-tight text-text-primary">{format(value)}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 h-11 w-full cursor-pointer accent-accent" />
    </div>
  );
}

/**
 * Replaces CostOfMissedCalls on the homepage. Same tested formula (missedCallMath.ts), no invented benchmarks:
 * the chart is the honest consequence of the maths — the same monthly loss, stacking up month after month.
 */
export function CostOfSilence() {
  const reduced = usePrefersReducedMotion();
  const [inputs, setInputs] = useState<MissedCallInputs>(CALCULATOR_DEFAULTS);
  const set = <K extends keyof MissedCallInputs>(k: K) => (v: number) => setInputs((p) => ({ ...p, [k]: v }));
  const r = calculateMissedCallCost(inputs);
  const shown = useCountUp(r.annualRevenueAtStake, reduced);

  return (
    <section id="calculator" aria-labelledby="cost-heading" className={sectionY}>
      <div className={container}>
        <p className={eyebrow}>The cost of silence</p>
        <h2 id="cost-heading" className={h2}>Every unanswered ring has a price.</h2>
        <p className={lead}>
          Callers who reach voicemail usually call the next company on the list. Move the sliders to your own numbers
          and watch what that adds up to over a year.
        </p>

        <div className={`${panel} mt-10 grid overflow-hidden lg:grid-cols-[1fr_1.25fr]`}>
          <div className="flex flex-col gap-6 p-6 sm:p-8">
            <Slider label="Calls per week" value={inputs.callsPerWeek} min={10} max={200} step={5} onChange={set('callsPerWeek')} format={(v) => `${v}`} />
            <Slider label="Share you miss" value={inputs.missedPercent} min={0} max={80} step={5} onChange={set('missedPercent')} format={(v) => `${v}%`} />
            <Slider label="Missed callers who would have booked" value={inputs.bookRatePercent} min={5} max={80} step={5} onChange={set('bookRatePercent')} format={(v) => `${v}%`} />
            <Slider label="Average job value" value={inputs.jobValue} min={50} max={2000} step={25} onChange={set('jobValue')} format={usd} />
          </div>

          <div className="flex flex-col gap-5 border-t border-border bg-bg-tertiary p-6 sm:p-8 lg:border-s lg:border-t-0">
            <div>
              <p className="text-sm font-medium text-text-secondary">Revenue at stake each year</p>
              <p className="mt-1 font-display text-5xl font-semibold leading-none tracking-tightest text-text-primary sm:text-7xl" aria-hidden="true">
                {usd(shown)}
              </p>
              <p className="sr-only" aria-live="polite" aria-atomic="true">{usd(r.annualRevenueAtStake)} a year</p>
              <p className="mt-2 text-sm text-text-secondary">About {usd(r.monthlyRevenueAtStake)} a month · {num(r.bookedJobsPerMonth)} jobs that never got booked.</p>
            </div>

            <figure aria-label="Revenue at stake building up month by month">
              <div className="flex h-32 items-end gap-1.5" aria-hidden="true">
                {MONTHS.map((_, i) => {
                  const h = Math.max(4, ((i + 1) / 12) * 100);
                  return (
                    <div key={i} className="flex h-full flex-1 items-end">
                      <div
                        className={`w-full rounded-t-sm transition-[height] duration-slow ease-out-expo motion-reduce:transition-none ${i === 11 ? 'bg-cta' : 'bg-text-primary/70'}`}
                        style={{ height: r.monthlyRevenueAtStake > 0 ? `${h}%` : '4px' }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1.5 flex gap-1.5 font-mono text-[0.6875rem] text-text-secondary" aria-hidden="true">
                {MONTHS.map((m, i) => <span key={i} className="flex-1 text-center">{m}</span>)}
              </div>
              <figcaption className="mt-2 text-xs text-text-secondary">Cumulative revenue at stake, month by month, at your numbers.</figcaption>
            </figure>

            <div className="rounded-xl border border-border bg-bg-secondary p-4 text-sm leading-relaxed text-text-secondary">
              <p className="font-semibold text-text-primary">How this is calculated</p>
              <p className="mt-1">
                {inputs.callsPerWeek} calls a week × {inputs.missedPercent}% missed × 52 ÷ 12 = <strong className="text-text-primary">{num(r.missedPerMonth)}</strong> missed calls a month.
              </p>
              <p className="mt-1">
                × {inputs.bookRatePercent}% booked = <strong className="text-text-primary">{num(r.bookedJobsPerMonth)}</strong> jobs × {usd(inputs.jobValue)} = <strong className="text-text-primary">{usd(r.monthlyRevenueAtStake)}</strong> a month.
              </p>
            </div>

            <p className="text-xs leading-relaxed text-text-secondary">
              This is an estimate from the numbers you entered, not a promise of results. Sarah can only recover the calls she is able to answer and book.
            </p>

            <ButtonLink to="/signup" size="lg" className="w-full" onClick={() => trackHomeCta('calculator_primary')}>
              Start free trial
              <ArrowRight size={18} aria-hidden="true" className="rtl:-scale-x-100" />
            </ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}
