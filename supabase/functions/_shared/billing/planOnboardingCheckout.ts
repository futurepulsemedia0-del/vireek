// supabase/functions/_shared/billing/planOnboardingCheckout.ts
//
// Checkout for the plan step (/onboarding/plan), called from create-checkout-session when body.source === "onboarding".
// No Deno globals and no npm imports: every dependency is injected, so Vitest drives it with fakes
// (planOnboardingCheckout.test.ts) and the edge function wires the real Stripe / Supabase clients.
//
// Guarantees, each covered by a test:
//   * planId / billing are whitelisted server-side; the price id comes from secrets, never from the client.
//   * ENTITLEMENTS ARE NEVER WRITTEN HERE. The only profiles write is stripe_customer_id (linking, not entitlement).
//     plan / minutes / subscription_status / trial_* change only in stripe-webhook after Stripe confirms.
//   * Idempotent: an existing subscription short-circuits, an open session for the same plan/cycle is reused, and the
//     Stripe call itself carries an idempotency key, so double-clicks / two tabs never create two subscriptions.
//   * Rate limited per user. Logs carry no email, name or card data.

import { checkoutTaxParams, isAutomaticTaxEnabled, priceTaxVerdict } from "./stripeTax.ts";
import { chooseBillingCurrency, parseEnabledCurrencies, priceCurrencyMatches, priceEnvNameFor, type BillingCurrency } from "./currencyPricing.ts";
import { checkoutLocaleFor } from "./billingProfile.ts";
import { isPurchasablePlan, PURCHASABLE_PLANS, type PurchasablePlanId } from "./planCatalog.ts";
import { TRIAL_DAYS } from "./trialLifecycle.ts";

export type Billing = "monthly" | "annual";
export type TrialMode = "card_required" | "no_card" | "none";
export type OnboardingOutcome = { status: number; body: Record<string, unknown> };

// deno-lint-ignore no-explicit-any
type Any = any;

export interface OnboardingDeps {
  stripe: Any;
  admin: Any;
  limiter: { hit(bucket: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; retryAfter: number }> };
  readEnv: (key: string) => string | undefined;
  siteUrl: string;
  now: () => number;
  log?: (event: string, data?: Record<string, unknown>) => void;
}

const LIVE_SUB_STATUSES = new Set(["active", "trialing", "past_due", "unpaid"]);
const PROMO_RE = /^[A-Za-z0-9_-]{3,40}$/;
const PUBLISHABLE_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;
// Embedded checkout keeps the fields the old Payment Link collected. Email comes from the Stripe customer; phone is built in.
const EMBEDDED_CUSTOM_FIELDS = [
  { key: "full_name", label: { type: "custom", custom: "Full name" }, type: "text", text: { minimum_length: 2, maximum_length: 100 } },
  { key: "business_name", label: { type: "custom", custom: "Business name" }, type: "text", text: { minimum_length: 2, maximum_length: 120 } },
];
const PUBLISHABLE_RE = /^pk_(test|live)_[A-Za-z0-9]+$/;
// Embedded checkout keeps the fields the old Payment Link collected. Email comes from the Stripe customer; phone is built in.
const EMBEDDED_CUSTOM_FIELDS = [
  { key: "full_name", label: { type: "custom", custom: "Full name" }, type: "text", text: { minimum_length: 2, maximum_length: 100 } },
  { key: "business_name", label: { type: "custom", custom: "Business name" }, type: "text", text: { minimum_length: 2, maximum_length: 120 } },
];
const IDEMPOTENCY_BUCKET_MS = 10 * 60 * 1000;
const err = (status: number, code: string, message: string): OnboardingOutcome => ({ status, body: { error: message, code } });

export function isBilling(v: unknown): v is Billing {
  return v === "monthly" || v === "annual";
}

/** Secret name holding the Stripe price id: STRIPE_PRICE_STARTER (monthly) / STRIPE_PRICE_STARTER_ANNUAL (annual). */
export function priceEnvName(plan: PurchasablePlanId, billing: Billing, currency: BillingCurrency = "usd"): string {
  const base = PURCHASABLE_PLANS.find((p) => p.id === plan)!.priceEnv;
  return priceEnvNameFor(base, billing, currency);
}

export function emailKey(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.trim().toLowerCase().split("@");
  return local && domain ? `${local.split("+")[0]}@${domain}` : null;
}

/** Text shown next to the pay button on Stripe's page. Plain facts only. [COUNSEL] wording needs legal review before launch. */
export function renewalDisclosure(billing: Billing, trial: TrialMode | "off"): string {
  const period = billing === "annual" ? "year" : "month";
  const renew = `Your subscription renews automatically every ${period} until you cancel. You can cancel any time from Billing in your Vireek account.`;
  if (trial === "card_required") return `Free for ${TRIAL_DAYS} days, then billed every ${period}. Your card is charged when the trial ends unless you cancel before then. ${renew}`;
  if (trial === "no_card") return `Free for ${TRIAL_DAYS} days with no card needed. Add a payment method before the trial ends to continue; otherwise the trial ends. ${renew}`;
  return renew;
}

export function idempotencyKey(userId: string, plan: string, billing: Billing, trial: boolean, promo: string | null, now: number, ui: "hosted" | "embedded" = "hosted"): string {
  // Hosted keys are unchanged. Embedded gets its own suffix: Stripe rejects a reused key whose parameters differ.
  return `onb:${userId}:${plan}:${billing}:${trial ? 1 : 0}:${promo ?? "-"}:${Math.floor(now / IDEMPOTENCY_BUCKET_MS)}${ui === "embedded" ? ":emb" : ""}`;
}
export async function runOnboardingCheckout(
  d: OnboardingDeps,
  input: { userId: string; planId: unknown; billing: unknown; promoCode?: unknown; currency?: unknown; language?: unknown; ui?: unknown },
): Promise<OnboardingOutcome> {
  const log = d.log ?? (() => {});
  const { userId } = input;

  if (!isPurchasablePlan(input.planId)) return err(400, "not_eligible", "Unknown plan.");
  const plan: PurchasablePlanId = input.planId;
  const billing: Billing = input.billing === undefined || input.billing === null ? "monthly" : (input.billing as Billing);
  if (!isBilling(billing)) return err(400, "not_eligible", "Unknown billing period.");
  const embedded = input.ui === "embedded";
  const rawPk = d.readEnv("STRIPE_PUBLISHABLE_KEY");
  const publishableKey = rawPk && PUBLISHABLE_RE.test(rawPk) ? rawPk : null;
  if (embedded && !publishableKey) {
    log("onboarding_publishable_key_missing", { plan, billing });
    return err(500, "not_configured", "This billing option isn't available yet.");
  }
  const embedded = input.ui === "embedded";
  const rawPk = d.readEnv("STRIPE_PUBLISHABLE_KEY");
  const publishableKey = rawPk && PUBLISHABLE_RE.test(rawPk) ? rawPk : null;
  if (embedded && !publishableKey) {
    log("onboarding_publishable_key_missing", { plan, billing });
    return err(500, "not_configured", "This billing option isn't available yet.");
  }

  const rl = await d.limiter.hit(`onb_checkout:${userId}`, 8, 60).catch(() => ({ allowed: true, retryAfter: 0 }));
  if (!rl.allowed) return { status: 429, body: { error: "Too many attempts. Please wait a moment.", code: "rate_limited", retryAfter: rl.retryAfter } };

  let priceId = d.readEnv(priceEnvName(plan, billing));
  if (!priceId) {
    log("onboarding_price_missing", { plan, billing });
    return err(billing === "annual" ? 409 : 500, billing === "annual" ? "annual_unavailable" : "not_configured", "This billing option isn't available yet.");
  }

  const { data: profile } = await d.admin
    .from("profiles")
    .select("stripe_customer_id, stripe_subscription_id, email, full_name, role, trial_used_at, trial_state, billing_currency")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || profile.role !== "owner") return err(403, "not_eligible", "Only the account owner can choose a plan.");

  // 1) Already subscribed (profile, or Stripe knows one the webhook has not delivered yet) -> no second subscription.
  if (profile.stripe_subscription_id || ["trialing", "converted"].includes(profile.trial_state)) {
    return { status: 200, body: { alreadySubscribed: true } };
  }
  if (profile.stripe_customer_id) {
    const subs = await d.stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "all", limit: 10 });
    if ((subs.data ?? []).some((s: Any) => LIVE_SUB_STATUSES.has(s.status))) return { status: 200, body: { alreadySubscribed: true } };
  }

  // 2) Reuse the open session for the same plan + cycle (refresh, second tab, back button).
  const { data: intent } = await d.admin.from("plan_onboarding").select("plan, billing, checkout_session_id").eq("user_id", userId).maybeSingle();
   // A promo typed on the embedded page must not be swallowed by an older open session, so it forces a fresh one.
  const newPromoOnEmbedded = embedded && typeof input.promoCode === "string" && input.promoCode.trim() !== "";
  let supersededSessionId: string | null = null;

  // A promo typed on the embedded page must not be swallowed by an older open session, so it forces a fresh one.
  const newPromoOnEmbedded = embedded && typeof input.promoCode === "string" && input.promoCode.trim() !== "";
  let supersededSessionId: string | null = null;
  if (intent?.checkout_session_id && intent.plan === plan && intent.billing === billing) {
    try {
      const existing = await d.stripe.checkout.sessions.retrieve(intent.checkout_session_id);
      if (existing.status === "open" && !newPromoOnEmbedded) {
        if (embedded && existing.ui_mode === "embedded" && existing.client_secret) return { status: 200, body: { clientSecret: existing.client_secret, publishableKey, reused: true } };
        if (!embedded && existing.url) return { status: 200, body: { url: existing.url, reused: true } };
      }
      if (existing.status === "complete") return { status: 200, body: { processing: true } }; // paid; the webhook is on its way
      if (existing.status === "open" && embedded) supersededSessionId = intent.checkout_session_id;
      if (existing.status === "open" && embedded) supersededSessionId = intent.checkout_session_id;
    } catch (e) {
      log("onboarding_session_lookup_failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }

  // 3) Trial policy (config) + one-trial-per-person guard (same rules the webhook enforces via claim_trial()).
  const { data: cfg } = await d.admin.from("plan_onboarding_config").select("trial_mode").eq("id", true).maybeSingle();
  const mode: TrialMode = cfg?.trial_mode === "no_card" || cfg?.trial_mode === "none" ? cfg.trial_mode : "card_required";
  let trialEligible = mode !== "none" && !profile.trial_used_at && (profile.trial_state ?? "none") === "none";
  const key = emailKey(profile.email);
  if (trialEligible && key) {
    const { data: claims } = await d.admin.from("trial_claims").select("user_id").eq("email_key", key).neq("user_id", userId).limit(1);
    if (claims && claims.length > 0) trialEligible = false;
  }

  // 4) Promo code: validated server-side; a valid code replaces Stripe's own promo field (they cannot be combined).
  let promoId: string | null = null;
  const rawPromo = typeof input.promoCode === "string" ? input.promoCode.trim() : "";
  if (rawPromo) {
    if (!PROMO_RE.test(rawPromo)) return err(400, "promo_invalid", "That promo code isn't valid.");
    const found = await d.stripe.promotionCodes.list({ code: rawPromo, active: true, limit: 1 });
    promoId = found.data?.[0]?.id ?? null;
    if (!promoId) return err(400, "promo_invalid", "That promo code isn't valid.");
  }

  // 4b) Currency: the Stripe customer's currency lock wins, then an explicit request, then the saved preference, then USD.
  let lockedCurrency: string | null = null;
  if (profile.stripe_customer_id) {
    try {
      const c = await d.stripe.customers.retrieve(profile.stripe_customer_id);
      lockedCurrency = c?.deleted ? null : (c?.currency ?? null);
    } catch (e) {
      log("onboarding_customer_currency_lookup_failed", { error: e instanceof Error ? e.message : String(e) });
    }
  }
  const choice = chooseBillingCurrency({
    requested: input.currency,
    profile: profile.billing_currency,
    customerCurrency: lockedCurrency,
    enabled: parseEnabledCurrencies(d.readEnv("STRIPE_BILLING_CURRENCIES")),
    hasPrice: (c) => Boolean(d.readEnv(priceEnvName(plan, billing, c))),
  });
  if (!choice.ok) return err(409, choice.code, choice.message);
  priceId = d.readEnv(priceEnvName(plan, billing, choice.currency))!;

  // 5) Tax: same opt-in and tax-inclusive guard as the existing checkout.
  const taxEnabled = isAutomaticTaxEnabled(d.readEnv("STRIPE_AUTOMATIC_TAX"));
  if (taxEnabled) {
    const price = await d.stripe.prices.retrieve(priceId);
    if (typeof price.currency === "string" && !priceCurrencyMatches(price.currency, choice.currency)) {
      log("price_currency_mismatch", { plan, billing, expected: choice.currency });
      return err(500, "not_configured", "This plan's price is not configured correctly yet. Please contact support.");
    }
    if (priceTaxVerdict(price.tax_behavior) === "inclusive") {
      log("price_tax_inclusive_blocked", { plan, billing });
      return err(500, "not_configured", "This plan's price is not configured correctly yet. Please contact support.");
    }
  }

  // 6) Customer (idempotent: two tabs never create two customers). Linking only, not an entitlement.
  let customerId: string | undefined = profile.stripe_customer_id ?? undefined;
  if (!customerId) {
    const customer = await d.stripe.customers.create(
      { email: profile.email ?? undefined, name: profile.full_name ?? undefined, metadata: { supabase_user_id: userId } },
      { idempotencyKey: `cust:${userId}` },
    );
    customerId = customer.id as string;
    await d.admin.from("profiles").update({ stripe_customer_id: customerId }).eq("id", userId).is("stripe_customer_id", null);
  }

  const meta = { supabase_user_id: userId, plan_id: plan, billing, source: "onboarding" };
  const trialDays = trialEligible ? TRIAL_DAYS : 0;
  const session = await d.stripe.checkout.sessions.create(
    {
      mode: "subscription",
      customer: customerId,
      client_reference_id: userId,
      locale: checkoutLocaleFor(input.language),
      line_items: [{ price: priceId, quantity: 1 }],
      ...(embedded
        ? {
            ui_mode: "embedded",
            return_url: `${d.siteUrl}/onboarding/plan?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
            custom_fields: EMBEDDED_CUSTOM_FIELDS,
            phone_number_collection: { enabled: true },
            // The embedded page owns the promo box, so Stripe's own box stays off.
            ...(promoId ? { discounts: [{ promotion_code: promoId }] } : {}),
          }
        : {
          
      ...(embedded
        ? {
            ui_mode: "embedded",
            return_url: `${d.siteUrl}/onboarding/plan?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
            custom_fields: EMBEDDED_CUSTOM_FIELDS,
            phone_number_collection: { enabled: true },
            // The embedded page owns the promo box, so Stripe's own box stays off.
            ...(promoId ? { discounts: [{ promotion_code: promoId }] } : {}),
          }
        : {
            success_url: `${d.siteUrl}/onboarding/plan?checkout=success`,
            cancel_url: `${d.siteUrl}/onboarding/plan?checkout=cancelled`,
            ...(promoId ? { discounts: [{ promotion_code: promoId }] } : { allow_promotion_codes: true }),
          }),
          }),
      ...(trialEligible && mode === "no_card" ? { payment_method_collection: "if_required" } : {}),
      custom_text: { submit: { message: renewalDisclosure(billing, trialEligible ? mode : "off") } },
      ...checkoutTaxParams(taxEnabled, { hasCustomer: true }),
      metadata: meta,
      subscription_data: {
        metadata: meta,
        ...(trialDays > 0 ? { trial_period_days: trialDays } : {}),
        ...(trialEligible && mode === "no_card" ? { trial_settings: { end_behavior: { missing_payment_method: "cancel" } } } : {}),
      },
    },
    { idempotencyKey: idempotencyKey(userId, plan, billing, trialEligible, promoId, d.now(), embedded ? "embedded" : "hosted"), embedded ? "embedded" : "hosted") },
  );

  // Intent bookkeeping only (not an entitlement): lets the page resume at "checkout" on any device.
  await d.admin.from("plan_onboarding").upsert(
    { user_id: userId, plan, billing, step: "checkout", checkout_session_id: session.id, checkout_started_at: new Date(d.now()).toISOString(), updated_at: new Date(d.now()).toISOString() },
    { onConflict: "user_id" },
  );

  if (supersededSessionId) {
    // Best effort: the old unpaid session must not stay payable next to the new one.
    try { await d.stripe.checkout.sessions.expire(supersededSessionId); } catch (e) { log("onboarding_old_session_expire_failed", { error: e instanceof Error ? e.message : String(e) }); }
  }
   if (supersededSessionId) {
    // Best effort: the old unpaid session must not stay payable next to the new one.
    try { await d.stripe.checkout.sessions.expire(supersededSessionId); } catch (e) { log("onboarding_old_session_expire_failed", { error: e instanceof Error ? e.message : String(e) }); }
  }
  log("onboarding_checkout_created", { plan, billing, trial: trialEligible, promo: !!promoId, ui: embedded ? "embedded" : "hosted" });
  if (embedded) {
    if (!session.client_secret) return err(502, "unavailable", "Checkout could not be started. Please try again.");
    return { status: 200, body: { clientSecret: session.client_secret, publishableKey } };
  }
  return { status: 200, body: { url: session.url } };
  return { status: 200, body: { url: session.url } };
}

/** Is the open session still usable? Expired sessions send the person back to step "plan". Never grants anything. */
export async function reconcileOnboardingCheckout(d: OnboardingDeps, userId: string): Promise<OnboardingOutcome> {
  const { data: intent } = await d.admin.from("plan_onboarding").select("checkout_session_id, step").eq("user_id", userId).maybeSingle();
  if (!intent?.checkout_session_id) return { status: 200, body: { outcome: "none" } };
  try {
    const s = await d.stripe.checkout.sessions.retrieve(intent.checkout_session_id);
    if (s.status === "expired") {
      await d.admin.from("plan_onboarding").update({ step: "plan", checkout_session_id: null, updated_at: new Date(d.now()).toISOString() }).eq("user_id", userId).eq("checkout_session_id", intent.checkout_session_id);
      return { status: 200, body: { outcome: "expired" } };
    }
    return { status: 200, body: { outcome: s.status === "complete" ? "complete" : "open" } };
  } catch {
    return { status: 200, body: { outcome: "none" } };
  }
}
