import type { ReactNode } from 'react';
import { useCurrency } from '@/contexts/CurrencyContext';
import { formatPrice } from '@/lib/currency';
import { PRICING_PLANS, type BillingCycle, type PricingPlan, type PlanId } from '@/lib/pricing';

const SELF_SERVE = PRICING_PLANS.filter((p) => p.id !== 'enterprise');
const ENTERPRISE = PRICING_PLANS.find((p) => p.id === 'enterprise')!;

function Signal({ level }: { level: number }) {
  return (
    <svg viewBox="0 0 64 52" aria-hidden="true" className="h-11 w-14 fill-none stroke-current text-text-primary" strokeWidth="1.4">
      <circle cx="32" cy="42" r="4" />
      {Array.from({ length: Math.max(level, 1) }, (_, i) => i + 1).map((j) => (
        <path key={j} d={`M${32 - 9 * j} ${42 - 6 * j}Q32 ${42 - 15 * j} ${32 + 9 * j} ${42 - 6 * j}`} />
      ))}
    </svg>
  );
}

export function PlanCards({ billing, bestId, renderButton }: {
  billing: BillingCycle;
  bestId: PlanId;
  renderButton: (plan: PricingPlan, primary: boolean) => ReactNode;
}) {
  const { currency } = useCurrency();
  const price = (usd: number) => formatPrice(usd, currency);
  return (
    <div className="mx-auto max-w-6xl">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {SELF_SERVE.map((plan, level) => {
          const best = plan.id === bestId;
          const paid = (plan.monthly ?? 0) > 0;
          return (
            <article
              key={plan.id}
              className={`flex flex-col rounded-2xl border bg-bg-secondary p-6 ${best ? 'border-accent ring-1 ring-accent' : 'border-border'}`}
            >
              <Signal level={level} />
              <h3 className="mt-4 font-display text-3xl text-text-primary">{plan.name}</h3>
              <p className="mt-2 text-sm text-text-secondary sm:min-h-16">{plan.tagline}</p>
              <p className="mt-4 font-display text-5xl tabular-nums text-text-primary">
                {price(billing === 'annual' ? (plan.annual ?? 0) / 12 : (plan.monthly ?? 0))}
              </p>
              <p className="mb-4 mt-1 text-sm text-text-muted sm:min-h-10">
                {!paid ? 'Free to start' : billing === 'annual' ? `Per month, ${price(plan.annual ?? 0)} billed yearly` : 'Per month, billed monthly'}
              </p>
              {renderButton(plan, best)}
              <p className="mt-6 border-y border-border py-4 text-sm text-text-secondary">
                <span className="me-2 text-3xl font-bold tabular-nums text-text-primary">{plan.minutes.replace(' min', '')}</span>
                voice minutes
                <span className="block">{plan.overage ?? 'No overage'}</span>
              </p>
              <ul className="mt-4 space-y-2 text-sm text-text-primary">
                {plan.features.map((f) => <li key={f}>{f}</li>)}
              </ul>
            </article>
          );
        })}
      </div>
      <div className="mt-4 flex flex-col gap-5 rounded-2xl border border-border p-6 md:flex-row md:items-center md:justify-between">
        <div>
          <h3 className="font-display text-3xl text-text-primary">
            {ENTERPRISE.name}, from {price(ENTERPRISE.startingAt ?? 0)}/month
          </h3>
          <p className="mt-2 text-text-secondary">{ENTERPRISE.tagline} {ENTERPRISE.minutes} included.</p>
        </div>
        <div className="md:w-56">{renderButton(ENTERPRISE, false)}</div>
      </div>
    </div>
  );
}
