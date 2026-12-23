import { CurrencySwitcher } from '@/components/CurrencySwitcher';
import { useCurrency } from '@/contexts/CurrencyContext';
import { CURRENCIES, formatPrice } from '@/lib/currency';
import { PRICING_PLANS, type BillingCycle } from '@/lib/pricing';

export function CurrencyPanel({ billing }: { billing: BillingCycle }) {
  const { currency } = useCurrency();
  const paid = PRICING_PLANS.filter((p) => (p.monthly ?? 0) > 0);
  return (
    <section aria-labelledby="currency-title" className="px-6 py-12">
      <div className="mx-auto max-w-5xl rounded-2xl border border-border bg-bg-secondary p-6 md:p-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 id="currency-title" className="font-display text-3xl text-text-primary">See prices in your currency</h2>
            <p className="mt-2 text-sm text-text-secondary">
              Changes every price on this page. Conversions are estimates; checkout shows the amount you pay.
            </p>
          </div>
          <CurrencySwitcher className="min-h-11" />
        </div>
        <dl aria-live="polite" className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-3">
          {paid.map((p) => (
            <div key={p.id}>
              <dt className="text-sm text-text-secondary">{p.name}, {billing === 'annual' ? 'per year' : 'per month'}</dt>
              <dd className="font-display text-3xl tabular-nums text-text-primary">
                {formatPrice((billing === 'annual' ? p.annual : p.monthly) ?? 0, currency)}
              </dd>
            </div>
          ))}
        </dl>
        {currency !== 'USD' && (
          <p className="mt-4 text-xs text-text-muted">Estimate based on 1 USD = {CURRENCIES[currency].rate} {currency}.</p>
        )}
      </div>
    </section>
  );
}
