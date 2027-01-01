import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FIELDS, initialValues, missedCallResult } from '@/lib/revenueCalc';
import { resourcePath } from '@/lib/resources';

const KEYS = ['missedPerWeek', 'closeRate', 'jobValue'] as const;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

export function RevenueBand() {
  const [values, setValues] = useState(() => initialValues('calls'));
  const { monthly } = missedCallResult(values);

  return (
    <section aria-labelledby="revenue-band-h" className="border-y border-border bg-bg-tertiary px-6 py-20">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2 lg:items-end">
        <div>
          <h2 id="revenue-band-h" className="text-balance text-3xl font-extrabold tracking-tight text-text-primary sm:text-4xl">
            What do unanswered calls cost you each month?
          </h2>
          {KEYS.map((key) => {
            const f = FIELDS.calls[key];
            const shown = f.unit === 'usd' ? usd.format(values[key]) : f.unit === 'percent' ? `${values[key]}%` : values[key];
            return (
              <label key={key} className="mt-7 block text-sm font-semibold text-text-primary">
                <span className="flex justify-between gap-4">
                  <span>{f.label}</span>
                  <span className="tabular-nums">{shown}</span>
                </span>
                <input
                  type="range"
                  className="focus-ring mt-3 w-full accent-current"
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  value={values[key]}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: Number(e.target.value) }))}
                />
              </label>
            );
          })}
        </div>
        <div>
          <p className="text-text-secondary">Estimated revenue at risk per month</p>
          <output aria-live="polite" className="my-3 block text-6xl font-extrabold tabular-nums tracking-tight text-text-primary sm:text-8xl">
            {usd.format(monthly)}
          </output>
          <p className="text-sm text-text-secondary">An estimate based only on the numbers you set.</p>
          <Link to={resourcePath('missed-call-revenue-calculator')} className="focus-ring mt-6 inline-block text-sm font-semibold text-text-primary underline underline-offset-4">
            Open the full calculator
          </Link>
        </div>
      </div>
    </section>
  );
}
