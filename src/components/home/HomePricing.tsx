// Recreated: verify against original intent (recovered verbatim from homepage-redesign.patch)
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonAnchor, ButtonLink } from '@/components/ui/ButtonLink';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useExperiment } from '@/contexts/ExperimentContext';
import { formatPrice } from '@/lib/currency';
import { annualSavingPercent, HOME_PLAN_IDS, TRIAL, TRIAL_CARD_PHRASE, TRIAL_MINUTES } from '@/lib/homeContent';
import { trackHomeCta } from '@/lib/homeAnalytics';
import { PRICING_PLANS, type BillingCycle, type PricingPlan } from '@/lib/pricing';
import { resolvePlanTarget } from '@/lib/planOnboarding/checkoutTarget';
import { useAuth } from '@/contexts/AuthContext';
import { container, eyebrow, h2, panel, sectionY, textLink } from './sectionStyles';

const PLANS = HOME_PLAN_IDS.map((id) => PRICING_PLANS.find((p) => p.id === id)).filter(
  (p): p is PricingPlan => p !== undefined,
);

const MAX_SAVING = Math.max(0, ...PLANS.map((p) => annualSavingPercent(p.monthly, p.annual)));

export function HomePricing() {
  const { currency } = useCurrency();
  const { user } = useAuth();
  const variant = useExperiment('pricing_default_billing');
  // The visitor's choice wins; until then follow the experiment, even if its variant arrives after first render.
  const [chosen, setChosen] = useState<BillingCycle | null>(null);
  const billing: BillingCycle = chosen ?? (variant === 'monthly' ? 'monthly' : 'annual');

  return (
    <section id="pricing" aria-labelledby="pricing-heading" className={`${sectionY} border-t border-border`}>
      <div className={container}>
        <p className={eyebrow}>Pricing</p>
        <h2 id="pricing-heading" className={h2}>Pick the plan that fits your call volume</h2>

        <div role="group" aria-label="Billing period" className="mt-6 inline-flex rounded-xl border border-border bg-bg-tertiary p-1">
          {(['monthly', 'annual'] as const).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={billing === c}
              onClick={() => setChosen(c)}
              className={`focus-ring min-h-[44px] rounded-lg px-4 text-sm font-semibold ${
                billing === c ? 'bg-bg-secondary text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {c === 'monthly' ? 'Monthly' : 'Annual'}
              {c === 'annual' && MAX_SAVING > 0 && <span className="ms-1.5 text-xs font-normal">Save up to {MAX_SAVING}%</span>}
            </button>
          ))}
        </div>

        <ul className="mt-8 grid gap-6 md:grid-cols-3">
          {PLANS.map((plan) => {
            const total = billing === 'annual' ? plan.annual : plan.monthly;
            const perMonth = total === null ? null : billing === 'annual' ? Math.round(total / 12) : total;
            const { href, external } = resolvePlanTarget(plan.id, billing, user?.id);
            const label = plan.ctaLabel;
            return (
              <li key={plan.id} className={`${panel} flex min-w-0 flex-col p-6 ${plan.recommended ? 'border-text-primary' : ''}`}>
                <h3 className="flex items-center gap-2 text-lg font-semibold text-text-primary">
                  {plan.name}
                  {plan.recommended && (
                    <span className="rounded-full bg-bg-tertiary px-2 py-0.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-text-secondary">Recommended</span>
                  )}
                </h3>
                <p className="mt-1 min-h-[2.5rem] text-sm text-text-secondary">{plan.tagline}</p>
                <p className="mt-4 font-display text-4xl font-semibold text-text-primary">
                  {perMonth === null ? 'Custom' : formatPrice(perMonth, currency)}
                  {perMonth !== null && <span className="text-sm font-normal text-text-secondary"> /mo</span>}
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  {billing === 'annual' && total !== null ? `Billed ${formatPrice(total, currency)} a year` : 'Billed monthly'} · {plan.minutes} included
                </p>
                <p className="mt-1 min-h-[1rem] text-xs text-text-secondary">
                  {billing === 'annual' && plan.monthly !== null ? `Or ${formatPrice(plan.monthly, currency)} /mo billed monthly` : ''}
                </p>
                <ul className="mt-4 flex-1 space-y-2 text-sm text-text-primary">
                  {plan.features.slice(0, 4).map((f) => (
                    <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-text-secondary" aria-hidden="true" />{f}</li>
                  ))}
                </ul>
                {external ? (
                  <ButtonAnchor href={href} variant={plan.recommended ? 'primary' : 'secondary'} className="mt-6 w-full" onClick={() => trackHomeCta('pricing_plan', { plan: plan.id, billing })}>
                    {label}<span className="sr-only"> — {plan.name}</span>
                  </ButtonAnchor>
                ) : (
                  <ButtonLink to={href} variant={plan.recommended ? 'primary' : 'secondary'} className="mt-6 w-full" onClick={() => trackHomeCta('pricing_plan', { plan: plan.id, billing })}>
                    {label}<span className="sr-only"> — {plan.name}</span>
                  </ButtonLink>
                )}
              </li>
            );
          })}
        </ul>

        <p className="mt-6 text-sm text-text-secondary">
          {TRIAL.days}-day free trial, {TRIAL_CARD_PHRASE}. No contracts, cancel anytime. The trial includes {TRIAL_MINUTES} voice minutes.
        </p>
        <Link to="/pricing" className={textLink}>Compare every plan</Link>
      </div>
    </section>
  );
}
