import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { Button } from '@/components/ui/Button';
import { BackButton } from '@/components/ui/BackButton';
import { CookieConsent } from '@/components/CookieConsent';
import { PlanCards } from '@/components/pricing/PlanCards';
import { CompareTable } from '@/components/pricing/CompareTable';
import { PricingFaq } from '@/components/pricing/PricingFaq';
import { CurrencyPanel } from '@/components/pricing/CurrencyPanel';
import { PricingModeSwitch } from '@/components/pricing/PricingModeSwitch';
import { DeepContent } from '@/components/marketing/DeepContent';
import { useAuth } from '@/contexts/AuthContext';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useExperiment } from '@/contexts/ExperimentContext';
import { formatPrice } from '@/lib/currency';
import { PRICING_DEEP } from '@/lib/deepContent/enterprisePricingDeep';
import { buildSignupPath } from '@/lib/planOnboarding/intent';
import { resolvePlanTarget } from '@/lib/planOnboarding/checkoutTarget';
import { useSEO } from '@/lib/seo';
import {
  PRICING_PLANS,
  PRICING_FAQS,
  COMPARE_ROWS,
  COMPARE_VALUES,
  type BillingCycle,
  type PricingPlan,
  type CompareRow,
} from '@/lib/pricing';

const CARD_PLANS = PRICING_PLANS.filter((p) => ['starter', 'professional', 'business'].includes(p.id));
const SIDE_PLANS = PRICING_PLANS.filter((p) => p.id === 'free' || p.id === 'enterprise');
const H2 = 'font-display text-3xl tracking-tight text-text-primary md:text-4xl';

const monthlyPrice = (p: PricingPlan, billing: BillingCycle) =>
  billing === 'annual' ? Math.round((p.annual ?? 0) / 12) : (p.monthly ?? 0);

/** Plan price plus overage, derived from the strings in lib/pricing so there is one source of truth. */
function estimate(p: PricingPlan, billing: BillingCycle, minutes: number) {
  const included = Number(p.minutes.replace(/\D/g, ''));
  const rate = Number(p.overage?.match(/[\d.]+/)?.[0] ?? 0);
  return monthlyPrice(p, billing) + Math.max(0, minutes - included) * rate;
}

function PlanButton({ plan, billing, primary }: { plan: PricingPlan; billing: BillingCycle; primary?: boolean }) {
  const { user } = useAuth();
  const { href, external } = resolvePlanTarget(plan.id, billing, user?.id);
  const signup = !user && plan.id !== 'free' && plan.id !== 'enterprise' ? buildSignupPath(plan.id, billing) : null;
  const button = (
    <Button variant={primary ? 'primary' : 'secondary'} size="lg" className="w-full">
      {plan.ctaLabel}
    </Button>
  );
  return external && !signup ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="block">{button}</a>
  ) : (
    <Link to={signup ?? href} className="block">{button}</Link>
  );
}

function Calculator({ billing, minutes, setMinutes, urgent, setUrgent, rows, bestId }: {
  billing: BillingCycle;
  minutes: number;
  setMinutes: (n: number) => void;
  urgent: boolean;
  setUrgent: (b: boolean) => void;
  rows: { plan: PricingPlan; total: number; off: boolean }[];
  bestId: PricingPlan['id'];
}) {
  const { currency } = useCurrency();
  const max = Math.max(...rows.map((r) => r.total));
  return (
    <section aria-labelledby="calc-title" className="px-6 py-14">
      <div className="mx-auto grid max-w-5xl gap-10 rounded-2xl border border-border bg-bg-secondary p-6 md:grid-cols-2 md:p-10">
        <div>
          <h2 id="calc-title" className={H2}>Find your plan by call minutes</h2>
          <label htmlFor="minutes" className="mt-8 flex items-baseline justify-between gap-3 text-text-secondary">
            Minutes per month
            <span className="text-5xl tabular-nums text-text-primary">{minutes.toLocaleString('en-US')}</span>
          </label>
          <input
            id="minutes" type="range" min={60} max={4000} step={20} value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className="focus-ring h-11 w-full accent-accent"
          />
          <label className="flex min-h-11 items-center gap-3 text-text-primary">
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} className="h-5 w-5 accent-accent" />
            I need live emergency dispatch
          </label>
        </div>
        <ul className="flex flex-col justify-center gap-6">
          {rows.map(({ plan, total, off }) => (
            <li key={plan.id} className={off ? 'opacity-50' : ''}>
              <div className="flex justify-between gap-3 text-text-primary">
                <span>
                  {plan.name}
                  {off && ' (no dispatch)'}
                  {plan.id === bestId && <strong className="ml-2 text-accent">Lowest cost for you</strong>}
                </span>
                <span className="tabular-nums">{formatPrice(total, currency)}/mo</span>
              </div>
              <div aria-hidden="true" className="mt-2 h-2 rounded-full bg-bg-tertiary">
                <div
                  className={`h-2 rounded-full transition-[width] motion-reduce:transition-none ${plan.id === bestId ? 'bg-accent' : 'bg-text-secondary/40'}`}
                  style={{ width: `${(total / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
          <li className="text-sm text-text-secondary">
            Includes overage minutes{billing === 'annual' ? ', on annual billing' : ''}. Estimate, before tax.
          </li>
        </ul>
      </div>
    </section>
  );
}

function compareValue(p: PricingPlan, key: CompareRow['key']): string | boolean {
  if (key === 'minutes' || key === 'seats' || key === 'locations') return p[key];
  if (key === 'overage') return p.overage ?? false;
  return COMPARE_VALUES[key]?.[p.id] ?? false;
}

export function PricingPage() {
  useSEO({
    title: 'Pricing \u2014 Simple, Transparent Plans | Vireek',
    description:
      "Compare Vireek's Free, Starter, Professional, Business, and Enterprise plans, including included minutes and transparent overage rates.",
    canonical: 'https://vireek.com/pricing',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Vireek AI Voice Receptionist',
      description: 'AI voice receptionist for home service businesses — call answering, lead capture, and appointment booking.',
      brand: { '@type': 'Brand', name: 'Vireek' },
      offers: PRICING_PLANS.filter((p) => p.monthly !== null).map((p) => ({
        '@type': 'Offer', name: p.name, price: p.monthly, priceCurrency: 'USD', url: 'https://vireek.com/pricing',
      })),
    },
  });

  const { currency } = useCurrency();
  const defaultBilling = useExperiment('pricing_default_billing');
  const [billing, setBilling] = useState<BillingCycle>(defaultBilling as BillingCycle);
  const [minutes, setMinutes] = useState(500);
  const [urgent, setUrgent] = useState(false);

  const rows = CARD_PLANS.map((plan) => ({
    plan,
    total: estimate(plan, billing, minutes),
    off: urgent && !COMPARE_VALUES.dispatch?.[plan.id],
  }));
  const bestId = rows.filter((r) => !r.off).reduce((a, b) => (b.total < a.total ? b : a)).plan.id;

  return (
    <>
      <Header />
      <main className="min-h-screen bg-bg-primary pt-24">
        <section className="px-6 pt-12 text-center">
          <div className="mx-auto max-w-4xl">
            <div className="mb-8 text-left"><BackButton /></div>
            <h1 className="text-balance font-display text-5xl tracking-tight text-text-primary md:text-7xl">
              Priced by the calls you actually get.
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg text-text-secondary">
              Every plan includes 24/7 AI call answering. 14-day free trial on paid plans, no credit card required.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <CurrencySwitcher />
              <div role="group" aria-label="Billing period" className="inline-flex gap-1 rounded-full border border-border p-1">
                {(['monthly', 'annual'] as const).map((cycle) => (
                  <button
                    key={cycle} type="button" aria-pressed={billing === cycle} onClick={() => setBilling(cycle)}
                    className={`focus-ring min-h-11 rounded-full px-5 text-sm font-semibold ${billing === cycle ? 'bg-accent text-on-accent' : 'text-text-secondary'}`}
                  >
                    {cycle === 'monthly' ? 'Monthly' : 'Annual, 2 months free'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <PricingModeSwitch>
          <Calculator {...{ billing, minutes, setMinutes, urgent, setUrgent, rows, bestId }} />

          <section aria-label="Plans" className="px-6 pb-16">
            <div className="mx-auto max-w-5xl">
              <div className="grid border-t-2 border-text-primary md:grid-cols-3">
                {CARD_PLANS.map((plan) => {
                  const best = plan.id === bestId;
                  return (
                    <article key={plan.id} className={`flex flex-col gap-5 border-b border-border p-6 ${best ? 'bg-bg-secondary' : ''}`}>
                      <h3 className="font-display text-2xl text-text-primary">{plan.name}</h3>
                      <p className="min-h-12 text-text-secondary">{plan.tagline}</p>
                      <p className="text-text-secondary">
                        <span className="text-5xl tabular-nums text-text-primary">{formatPrice(monthlyPrice(plan, billing), currency)}</span> /month
                        <span className="mt-1 block text-sm">
                          {billing === 'annual' ? `${formatPrice(plan.annual ?? 0, currency)} billed yearly` : 'Billed monthly'}
                        </span>
                      </p>
                      <PlanButton plan={plan} billing={billing} primary={best} />
                      <ul className="flex flex-col">
                        {plan.features.map((f) => (
                          <li key={f} className="border-t border-border py-3 text-sm text-text-primary">{f}</li>
                        ))}
                      </ul>
                    </article>
                  );
                })}
              </div>
              <div className="mt-10 grid gap-6 md:grid-cols-2">
                {SIDE_PLANS.map((plan) => (
                  <div key={plan.id} className="flex flex-col gap-4 rounded-2xl border border-border p-6">
                    <h3 className="font-display text-2xl text-text-primary">
                      {plan.name}, {plan.startingAt ? `from ${formatPrice(plan.startingAt, currency)}/month` : formatPrice(0, currency)}
                    </h3>
                    <p className="flex-1 text-text-secondary">{plan.tagline} {plan.minutes} included.</p>
                    <PlanButton plan={plan} billing={billing} />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </PricingModeSwitch>

        <section className="px-6 py-16">
          <div className="mx-auto max-w-5xl">
            <h2 className={H2}>Compare the details</h2>
            <div className="mt-8 overflow-x-auto">
              <table className="w-full min-w-max border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b-2 border-text-primary text-text-primary">
                    <th scope="col" className="py-4"><span className="sr-only">Feature</span></th>
                    {PRICING_PLANS.map((p) => <th key={p.id} scope="col" className="px-3 py-4">{p.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {COMPARE_ROWS.map((row) => (
                    <tr key={row.key} className="border-b border-border">
                      <th scope="row" className="py-4 font-normal text-text-secondary">{row.label}</th>
                      {PRICING_PLANS.map((p) => {
                        const v = compareValue(p, row.key);
                        return (
                          <td key={p.id} className="px-3 py-4 text-text-primary">
                            {v === true ? <Check aria-label="Included" className="h-5 w-5 text-success" />
                              : v === false ? <Minus aria-label="Not included" className="h-4 w-4 text-graphic-muted" />
                              : v}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section className="px-6 py-16">
          <div className="mx-auto max-w-3xl">
            <h2 className={H2}>Before you start</h2>
            <div className="mt-6">
              {PRICING_FAQS.map((faq) => (
                <details key={faq.q} className="border-b border-border">
                  <summary className="focus-ring cursor-pointer py-5 text-lg text-text-primary">{faq.q}</summary>
                  <p className="pb-5 leading-7 text-text-secondary">{faq.a}</p>
                </details>
              ))}
            </div>
            <p className="mt-8 text-sm text-text-secondary">
              More questions? <Link to="/faq" className="text-accent underline">Visit the full FAQ</Link> or{' '}
              <Link to="/contact" className="text-accent underline">contact us</Link>.
            </p>
          </div>
        </section>

        <DeepContent data={PRICING_DEEP} idPrefix="pricing" />

        <section className="px-6 py-20 text-center">
          <h2 className={H2}>Stop losing jobs to voicemail</h2>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-5">
            <Link to="/login"><Button variant="primary" size="lg">Start Free Trial</Button></Link>
            <Link to="/enterprise" className="focus-ring text-accent underline">Talk to sales</Link>
          </div>
        </section>
      </main>
      <Footer />
      <CookieConsent />
    </>
  );
}
