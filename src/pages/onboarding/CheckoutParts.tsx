import type { BillingCycle } from '@/lib/pricing';
import { formatUsd, type OrderSummary, type PurchasablePlanId } from '@/lib/planOnboarding/embedded';
import { CHECKOUT_PLANS, formatFirstChargeDate } from '@/lib/planOnboarding/checkoutView';

interface PlanPickerProps {
  value: PurchasablePlanId;
  billing: BillingCycle;
  disabled: boolean;
  onChange: (plan: PurchasablePlanId) => void;
}

/** Native radios: arrow keys, focus and screen readers work without extra code. */
export function PlanPicker({ value, billing, disabled, onChange }: PlanPickerProps) {
  return (
    <fieldset className="vck-plans" disabled={disabled}>
      <legend className="vck-sr">Choose a plan</legend>
      {CHECKOUT_PLANS.map((p) => {
        const price = billing === 'annual' ? p.annual : p.monthly;
        if (price === null) return null;
        return (
          <label key={p.id} className="vck-option">
            <input type="radio" name="vck-plan" value={p.id} checked={p.id === value} onChange={() => onChange(p.id)} />
            <span className="vck-option-name">
              {p.name}
              <small>{p.minutes} · {p.seats}</small>
            </span>
            <span className="vck-option-price">
              {formatUsd(price)}
              <small> / {billing === 'annual' ? 'year' : 'month'}</small>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** The one question a buyer has: what do I pay now, and when is the first charge? */
export function DueTimeline({ summary }: { summary: OrderSummary }) {
  if (summary.trialDays === null) return null;
  return (
    <ol className="vck-timeline" aria-label="Billing timeline">
      <li>
        <strong>Today: {summary.dueToday}</strong>
        <span>Your {summary.trialDays}-day free trial starts.</span>
      </li>
      <li>
        <strong>{formatFirstChargeDate(new Date(), summary.trialDays)}: {summary.renewalAmount}</strong>
        <span>First charge, before tax and discounts. Cancel before then and you pay nothing.</span>
      </li>
    </ol>
  );
}
