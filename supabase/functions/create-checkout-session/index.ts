// Starts (or updates) a subscription for the plan the customer picked on
// src/pages/BillingPage.tsx. First-time subscribers get a Checkout URL;
// customers who already have an active subscription get it updated in
// place (Stripe prorates automatically) instead of getting a 2nd sub.
//
// Required secrets:
//   supabase secrets set STRIPE_SECRET_KEY=sk_live_xxxxx
//   supabase secrets set STRIPE_PRICE_STARTER=price_xxxxx
//   supabase secrets set STRIPE_PRICE_PROFESSIONAL=price_xxxxx
//   supabase secrets set STRIPE_PRICE_BUSINESS=price_xxxxx
//   supabase secrets set SITE_URL=https://vireek.com
// Deploy: supabase functions deploy create-checkout-session

import Stripe from "npm:stripe@17.4.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { withCors } from "../_shared/http/cors.ts";
import { checkoutTaxParams, isAutomaticTaxEnabled, priceTaxVerdict } from "../_shared/billing/stripeTax.ts";
import { chooseBillingCurrency, normalizeCurrency, parseEnabledCurrencies, priceCurrencyMatches, priceEnvNameFor } from "../_shared/billing/currencyPricing.ts";
import { checkoutLocaleFor } from "../_shared/billing/billingProfile.ts";
import { dbRateLimiter } from "../_shared/http/rateLimit.ts";
import { reconcileOnboardingCheckout, runOnboardingCheckout } from "../_shared/billing/planOnboardingCheckout.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};
function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

const PRICE_ENV_BY_PLAN: Record<string, string> = {
  starter: "STRIPE_PRICE_STARTER",
  professional: "STRIPE_PRICE_PROFESSIONAL",
  business: "STRIPE_PRICE_BUSINESS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
  const body = await req.json().catch(() => ({}));
  const { planId } = body;
  const isOnboarding = body?.source === "onboarding";
  const priceEnvKey = PRICE_ENV_BY_PLAN[planId];
  if (!priceEnvKey && !isOnboarding) return jsonResponse({ error: "Unknown plan." }, 400);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return jsonResponse({ error: "Missing Authorization header." }, 401);

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) return jsonResponse({ error: "Invalid or expired session." }, 401);
if (isOnboarding) {
  const onbStripeKey = Deno.env.get("STRIPE_SECRET_KEY");
  if (!onbStripeKey) return jsonResponse({ error: "Billing is not configured yet.", code: "not_configured" }, 500);
  const deps = {
    stripe: new Stripe(onbStripeKey, { apiVersion: "2024-11-20.acacia" }),
    admin,
    limiter: dbRateLimiter(admin),
    readEnv: (k: string) => Deno.env.get(k),
    siteUrl: (Deno.env.get("SITE_URL") || "https://vireek.com").replace(/\/$/, ""),
    now: () => Date.now(),
    log: (event: string, data?: Record<string, unknown>) => console.log(JSON.stringify({ event, ...data })),
  };
  const out = body?.action === "reconcile"
    ? await reconcileOnboardingCheckout(deps, userData.user.id)
    : await runOnboardingCheckout(deps, { userId: userData.user.id, planId, billing: body?.billing, promoCode: body?.promoCode, currency: body?.currency, language: body?.language, ui: body?.ui });
  return jsonResponse(out.body, out.status);
}
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
    let priceId = Deno.env.get(priceEnvKey);
    if (!stripeSecretKey || !priceId) {
      return jsonResponse({ error: `Billing is not configured yet (missing STRIPE_SECRET_KEY or ${priceEnvKey}).` }, 500);
    }
    const stripe = new Stripe(stripeSecretKey, { apiVersion: "2024-11-20.acacia" });
    const siteUrl = (Deno.env.get("SITE_URL") || "https://vireek.com").replace(/\/$/, "");

    const { data: profile } = await admin
      .from("profiles")
      .select("stripe_customer_id, stripe_subscription_id, email, full_name, billing_currency")
      .eq("id", userData.user.id)
      .maybeSingle();

    let customerId = profile?.stripe_customer_id as string | undefined;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: profile?.email ?? userData.user.email ?? undefined,
        name: profile?.full_name ?? undefined,
        metadata: { supabase_user_id: userData.user.id },
      });
      customerId = customer.id;
      await admin.from("profiles").update({ stripe_customer_id: customerId }).eq("id", userData.user.id);
    }

    const existingSubscriptionId = profile?.stripe_subscription_id as string | undefined;
    if (existingSubscriptionId) {
      const subscription = await stripe.subscriptions.retrieve(existingSubscriptionId);
      const currentItem = subscription.items.data[0];
      // The price must be in the subscription's own currency, or Stripe rejects the switch.
      const switchPriceId = Deno.env.get(priceEnvNameFor(priceEnvKey, "monthly", normalizeCurrency(currentItem.price.currency) ?? "usd"));
      if (!switchPriceId) return jsonResponse({ error: "This plan is not available in your billing currency yet.", code: "currency_unavailable" }, 409);
      await stripe.subscriptions.update(existingSubscriptionId, {
        items: [{ id: currentItem.id, price: switchPriceId }],
        proration_behavior: "create_prorations",
        metadata: { ...subscription.metadata, plan_id: planId },
      });
      await admin.from("profiles").update({ plan: planId }).eq("id", userData.user.id);
      return jsonResponse({ switched: true });
    }
    // Currency: the Stripe customer's currency lock wins, then an explicit request, then the saved preference, then USD.
    const customerNow = await stripe.customers.retrieve(customerId);
    const lockedCurrency = "deleted" in customerNow && customerNow.deleted ? null : (customerNow as Stripe.Customer).currency ?? null;
    const choice = chooseBillingCurrency({
      requested: body?.currency,
      profile: profile?.billing_currency,
      customerCurrency: lockedCurrency,
      enabled: parseEnabledCurrencies(Deno.env.get("STRIPE_BILLING_CURRENCIES")),
      hasPrice: (c) => Boolean(Deno.env.get(priceEnvNameFor(priceEnvKey, "monthly", c))),
    });
    if (!choice.ok) return jsonResponse({ error: choice.message, code: choice.code }, 409);
    priceId = Deno.env.get(priceEnvNameFor(priceEnvKey, "monthly", choice.currency))!;
    const chosenPrice = await stripe.prices.retrieve(priceId);
    if (!priceCurrencyMatches(chosenPrice.currency, choice.currency)) {
      console.error(JSON.stringify({ event: "price_currency_mismatch", price_id: priceId, expected: choice.currency }));
      return jsonResponse({ error: "This plan's price is not configured correctly yet. Please contact support." }, 500);
    }

    // Stripe Tax is opt-in (STRIPE_AUTOMATIC_TAX=true). Plans are priced tax-exclusive.
    const taxEnabled = isAutomaticTaxEnabled(Deno.env.get("STRIPE_AUTOMATIC_TAX"));
    if (taxEnabled) {
      const price = await stripe.prices.retrieve(priceId);
      const verdict = priceTaxVerdict(price.tax_behavior);
      if (verdict === "inclusive") {
        console.error(JSON.stringify({ event: "price_tax_inclusive_blocked", price_id: priceId }));
        return jsonResponse({ error: "This plan's price is not configured correctly yet. Please contact support." }, 500);
      }
      if (verdict === "unspecified") console.warn(JSON.stringify({ event: "price_tax_behavior_unspecified", price_id: priceId }));
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${siteUrl}/dashboard/billing?checkout=success`,
      cancel_url: `${siteUrl}/dashboard/billing?checkout=cancelled`,
      allow_promotion_codes: true,
      locale: checkoutLocaleFor(body?.language),
      // Renewal terms next to the pay button. [COUNSEL] approve wording.
      custom_text: {
        submit: {
          message: `Your subscription renews automatically every billing period at the price shown until you cancel. You can cancel any time at ${siteUrl}/dashboard/billing/cancel; cancelling stops future renewals and you keep access until the end of the period you have paid for.`,
        },
      },
      ...checkoutTaxParams(taxEnabled, { hasCustomer: true }),
      metadata: { supabase_user_id: userData.user.id, plan_id: planId },
      subscription_data: { metadata: { supabase_user_id: userData.user.id, plan_id: planId } },
    });

    return jsonResponse({ url: session.url });
  } catch (error) {
    const se = error as { type?: string; code?: string; param?: string; statusCode?: number; requestId?: string; message?: string };
    console.error(JSON.stringify({ event: "create_checkout_session_failed", error: se?.message ?? String(error), stripe_type: se?.type, stripe_code: se?.code, stripe_param: se?.param, stripe_status: se?.statusCode, stripe_request_id: se?.requestId }));
    return jsonResponse({ error: "Something went wrong starting checkout.", code: "unavailable", stripeCode: se?.code ?? null, stripeParam: se?.param ?? null }, 500);
  }
});
