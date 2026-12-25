// Pure view helpers for /checkout. Display only: Stripe's session stays the authority on dates and amounts.
import { PRICING_PLANS, type PricingPlan } from '@/lib/pricing';
import { isPurchasablePlanId, type PurchasablePlanId } from './embedded';

export type PurchasablePlan = PricingPlan & { id: PurchasablePlanId };

/** Plans that can be bought on this page, in pricing-page order. */
export const CHECKOUT_PLANS: PurchasablePlan[] = PRICING_PLANS.filter(
  (p): p is PurchasablePlan => isPurchasablePlanId(p.id) && p.monthly !== null,
);

/** "January 7, 2027": the calendar day `days` after `from`, in the visitor's time zone. */
export function formatFirstChargeDate(from: Date, days: number): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
