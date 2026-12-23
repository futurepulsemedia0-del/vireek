import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { CurrencySwitcher } from '@/components/CurrencySwitcher';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrency } from '@/contexts/CurrencyContext';
import { formatPrice } from '@/lib/currency';
import { PRICING_PLANS, type BillingCycle, type PricingPlan } from '@/lib/pricing';
import { resolvePlanTarget } from '@/lib/planOnboarding/checkoutTarget';

const CORE_PLANS = PRICING_PLANS.filter((plan) => plan.core);

function PlanCta({ plan, billing }: { plan: PricingPlan; billing: BillingCycle }) {
  const { user } = useAuth();
  const { href, external } = resolvePlanTarget(plan.id, billing, user?.id);
  const button = (
    <Button variant={plan.recommended ? 'primary' : 'secondary'} size="lg" className="w-full">
      {plan.ctaLabel}
    </Button>
  );
  return external ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="mt-6 block">{button}</a>
  ) : (
    <Link to={href} className="mt-6 block">{button}</Link>
  );
}

export function Pricing() {
  const [billing, setBilling] = useState<BillingCycle>('annual');
  const { currency } = useCurrency();
  const price = (usd: number) => formatPrice(usd, currency);

  return (
    <section id="pricing" aria-labelledby="home-pricing-title" className="py-24 md:py-28">
      <div className="mx-auto max-w-4xl px-6">
        <div className="text-center">
          <h2 id="home-pricing-title" className="font-display text-4xl tracking-tight text-text-primary md:text-6xl">
            Simple pricing. No surprises.
          </h2>
          <p className="mt-4 text-lg text-text-secondary">Paid plans start with a 14-day free trial. Cancel anytime.</p>
          <div role="group" aria-label="Billing period" className="mt-8 inline-flex gap-1 rounded-xl border border-border p-1">
            {(['monthly', 'annual'] as const).map((cycle) => (
              <button
                key={cycle} type="button" aria-pressed={billing === cycle} onClick={() => setBilling(cycle)}
                className={`focus-ring min-h-11 rounded-lg px-5 text-sm font-semibold ${billing === cycle ? 'bg-accent text-on-accent' : 'text-text-secondary hover:text-text-primary'}`}
              >
                {cycle === 'monthly' ? 'Monthly' : 'Annual, 2 months free'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {CORE_PLANS.map((plan) => (
            <article
              key={plan.id}
              className={`flex flex-col rounded-2xl border bg-bg-secondary p-8 ${plan.recommended ? 'border-accent ring-1 ring-accent' : 'border-border'}`}
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-display text-3xl text-text-primary">{plan.name}</h3>
                {plan.recommended && (
                  <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold text-text-primary">Most popular</span>
                )}
              </div>
              <p className="mt-2 text-sm text-text-secondary md:min-h-12">{plan.tagline}</p>
              <p className="mt-5 font-display text-5xl tabular-nums text-text-primary">
                {price(billing === 'annual' ? (plan.annual ?? 0) / 12 : (plan.monthly ?? 0))}
              </p>
              <p className="mt-1 text-sm text-text-muted">
                {billing === 'annual' ? `Per month, ${price(plan.annual ?? 0)} billed yearly` : 'Per month, billed monthly'}
              </p>
              <PlanCta plan={plan} billing={billing} />
              <p className="mt-2 text-center text-xs text-text-muted">{plan.ctaHint}</p>
              <p className="mt-6 border-y border-border py-4 text-sm text-text-secondary">
                <span className="me-2 text-3xl font-bold tabular-nums text-text-primary">{plan.minutes.replace(' min', '')}</span>
                voice minutes a month
              </p>
              <ul className="mt-4 space-y-3 text-sm text-text-primary">
                {plan.features.slice(0, 5).map((f) => (
                  <li key={f} className="flex gap-3">
                    <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-col items-center gap-4 text-center">
          <Link to="/pricing" className="focus-ring inline-flex min-h-11 items-center gap-2 font-semibold text-text-primary underline underline-offset-4">
            See all plans and the full comparison
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
          <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-text-secondary">
            <span>Show prices in</span>
            <CurrencySwitcher className="min-h-11" />
          </div>
          {currency !== 'USD' && <p className="text-xs text-text-muted">Estimates only. Checkout shows the amount you pay.</p>}
        </div>
      </div>
    </section>
  );
}
