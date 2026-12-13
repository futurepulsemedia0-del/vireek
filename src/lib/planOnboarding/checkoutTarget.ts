// src/lib/planOnboarding/checkoutTarget.ts
//
// Where a plan button on the marketing pages should go.
//   flag OFF (default): exactly what getPlanHref()/isExternalLink() return today (Stripe Payment Links).
//   flag ON  (VITE_EMBEDDED_CHECKOUT=true): everything stays on our own domain.
//       signed in  -> /checkout?plan=..&billing=..       (branded embedded checkout)
//       signed out -> /signup?plan=..&billing=..         (existing deep link: survives sign-up and email verification,
//                                                         then /onboarding/plan -> /checkout)
// src/lib/pricing.ts is a pricing-change-controlled file, so this lives beside the plan-step code instead of inside it.
// Free and Enterprise never change: they were never Stripe links.

import { getPlanHref, isExternalLink, type BillingCycle, type PlanId } from '@/lib/pricing';
import { buildCheckoutPath, embeddedCheckoutEnabled, isPurchasablePlanId } from './embedded';
import { buildSignupPath } from './intent';

export interface PlanTarget {
  href: string;
  /** True only for links that leave our domain (they must render as <a target="_blank">, not <Link>). */
  external: boolean;
}

export function resolvePlanTarget(
  planId: PlanId,
  billing: BillingCycle,
  userId?: string | null,
  enabled: boolean = embeddedCheckoutEnabled(),
): PlanTarget {
  if (enabled && isPurchasablePlanId(planId)) {
    return { href: userId ? buildCheckoutPath(planId, billing) : buildSignupPath(planId, billing), external: false };
  }
  return { href: getPlanHref(planId, billing, userId), external: isExternalLink(planId) };
}
