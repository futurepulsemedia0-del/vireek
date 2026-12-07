// supabase/functions/_shared/billing/currencyPricing.ts
//
// Pure helpers (no Deno / Stripe imports, so vitest covers every branch) for Vireek's OWN subscription prices per currency.
//
// Policy
//  - NO price, FX rate or tax rate lives here. Every amount is a Stripe Price the owner created; this file only decides WHICH
//    price id (read from secrets) to use for a plan + billing period + currency.
//  - USD keeps the existing secret names byte-for-byte (STRIPE_PRICE_STARTER, STRIPE_PRICE_STARTER_ANNUAL, ...), so nothing
//    changes until another currency is explicitly enabled.
//  - Other currencies append the ISO code: STRIPE_PRICE_STARTER_EUR, STRIPE_PRICE_STARTER_ANNUAL_EUR, ...
//  - A currency is offered only when it is listed in STRIPE_BILLING_CURRENCIES (default "usd") AND its price secret exists.
//  - Stripe locks a customer to the currency of their first subscription/invoice. That lock always wins over a preference.
//  - A missing price for an explicitly requested currency is an ERROR, never a silent switch to USD.

/** Only currencies the app already knows (src/lib/currency.ts CurrencyCode). Adding one here is a deliberate code change. */
export const SUPPORTED_BILLING_CURRENCIES = ["usd", "eur", "gbp", "cad", "aud", "aed", "try"] as const;
export type BillingCurrency = (typeof SUPPORTED_BILLING_CURRENCIES)[number];
export const DEFAULT_BILLING_CURRENCY: BillingCurrency = "usd";

export type BillingPeriod = "monthly" | "annual";

export function isBillingCurrency(v: unknown): v is BillingCurrency {
  return typeof v === "string" && (SUPPORTED_BILLING_CURRENCIES as readonly string[]).includes(v);
}

/** Lower-cases and validates; anything else -> null. */
export function normalizeCurrency(v: unknown): BillingCurrency | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toLowerCase();
  return isBillingCurrency(c) ? c : null;
}

/** "usd, EUR,gbp" -> ["usd","eur","gbp"]; unknown codes are dropped; USD is always present (it is the legacy default). */
export function parseEnabledCurrencies(raw: string | null | undefined): BillingCurrency[] {
  const out = new Set<BillingCurrency>([DEFAULT_BILLING_CURRENCY]);
  for (const part of (raw ?? "").split(",")) {
    const c = normalizeCurrency(part);
    if (c) out.add(c);
  }
  return [...out];
}

/** STRIPE_PRICE_STARTER (usd, monthly) / STRIPE_PRICE_STARTER_ANNUAL / STRIPE_PRICE_STARTER_EUR / STRIPE_PRICE_STARTER_ANNUAL_EUR. */
export function priceEnvNameFor(baseEnv: string, billing: BillingPeriod, currency: BillingCurrency): string {
  const period = billing === "annual" ? "_ANNUAL" : "";
  const cur = currency === DEFAULT_BILLING_CURRENCY ? "" : `_${currency.toUpperCase()}`;
  return `${baseEnv}${period}${cur}`;
}

/** Every secret name a plan's prices can live under (for reverse lookups price id -> plan). */
export function allPriceEnvNames(baseEnv: string): string[] {
  const names: string[] = [];
  for (const currency of SUPPORTED_BILLING_CURRENCIES) {
    for (const billing of ["monthly", "annual"] as const) names.push(priceEnvNameFor(baseEnv, billing, currency));
  }
  return names;
}

export type CurrencyChoice =
  | { ok: true; currency: BillingCurrency; source: "customer_lock" | "requested" | "profile" | "default" }
  | { ok: false; code: "currency_locked" | "currency_unavailable"; message: string; lockedTo?: BillingCurrency };

export interface ChooseCurrencyInput {
  /** What the person picked in this request (may be undefined). */
  requested?: unknown;
  /** profiles.billing_currency (saved preference). */
  profile?: unknown;
  /** Stripe customer.currency once the customer has had a subscription/invoice; null before that. */
  customerCurrency?: unknown;
  enabled: readonly BillingCurrency[];
  /** True when a price secret exists for (plan, billing, currency). Injected so this stays pure. */
  hasPrice: (currency: BillingCurrency) => boolean;
}

export function chooseBillingCurrency(i: ChooseCurrencyInput): CurrencyChoice {
  const locked = normalizeCurrency(i.customerCurrency);
  const requested = normalizeCurrency(i.requested);
  const profile = normalizeCurrency(i.profile);

  if (locked) {
    if (requested && requested !== locked) {
      return { ok: false, code: "currency_locked", lockedTo: locked, message: `Your account is billed in ${locked.toUpperCase()}. Contact support to change it.` };
    }
    if (!i.hasPrice(locked)) {
      return { ok: false, code: "currency_unavailable", lockedTo: locked, message: `This plan is not available in ${locked.toUpperCase()} yet.` };
    }
    return { ok: true, currency: locked, source: "customer_lock" };
  }

  if (i.requested !== undefined && i.requested !== null && i.requested !== "") {
    if (!requested || !i.enabled.includes(requested) || !i.hasPrice(requested)) {
      return { ok: false, code: "currency_unavailable", message: "That currency is not available for this plan." };
    }
    return { ok: true, currency: requested, source: "requested" };
  }

  // A saved preference is best effort: if it is no longer offered, fall back to the default instead of failing the checkout.
  if (profile && i.enabled.includes(profile) && i.hasPrice(profile)) return { ok: true, currency: profile, source: "profile" };
  if (!i.hasPrice(DEFAULT_BILLING_CURRENCY)) {
    return { ok: false, code: "currency_unavailable", message: "Billing is not configured yet." };
  }
  return { ok: true, currency: DEFAULT_BILLING_CURRENCY, source: "default" };
}

/** Config-mistake guard: the Stripe Price behind a secret must be in the currency its name says. */
export function priceCurrencyMatches(priceCurrency: string | null | undefined, expected: BillingCurrency): boolean {
  return (priceCurrency ?? "").toLowerCase() === expected;
}
