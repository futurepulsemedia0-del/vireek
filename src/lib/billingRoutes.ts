// billing.vireek.com is only an alias of the billing screens on the app host: it has no pages of its own.
// Dependency-free: runs in the Worker and under Vitest.

export const BILLING_HOSTNAME = 'billing.vireek.com';

const BASE = '/dashboard/billing';

/** The billing routes in src/App.tsx, relative to BASE. billingRoutes.test.ts fails if the two drift apart. */
export const BILLING_SUBPATHS: readonly string[] = [
  '', '/plans', '/update-payment', '/invoices', '/cancel', '/offboarding',
];

/**
 * App-host path for a path on the alias, or null when there is no such screen.
 * Both the short form ("/plans") and the full one ("/dashboard/billing/plans") are accepted.
 */
export function billingTarget(pathname: string): string | null {
  const bare = pathname.replace(/\/+$/, '');
  const sub = bare === BASE || bare.startsWith(`${BASE}/`) ? bare.slice(BASE.length) : bare;
  return BILLING_SUBPATHS.includes(sub) ? `${BASE}${sub}` : null;
}

export type BillingDecision =
  | { action: 'redirect'; location: string; canBePermanent: true }
  | { action: 'not-found' };

/**
 * The destination origin is fixed and the path comes from the list above, so no request can steer the
 * redirect elsewhere. The query is kept (Stripe's ?checkout=... survives). Writes are refused: a
 * redirected POST would turn into a GET. No Stripe webhook or API path is answered here.
 */
export function decideBillingHost(url: URL, isRead: boolean, appHost: string): BillingDecision {
  const target = isRead ? billingTarget(url.pathname) : null;
  return target
    ? { action: 'redirect', location: `https://${appHost}${target}${url.search}`, canBePermanent: true }
    : { action: 'not-found' };
}
