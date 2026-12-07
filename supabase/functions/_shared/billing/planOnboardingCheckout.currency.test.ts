import { describe, expect, it } from "vitest";
import { priceEnvName, runOnboardingCheckout, type OnboardingDeps } from "./planOnboardingCheckout.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const ENV: Record<string, string> = {
  STRIPE_PRICE_STARTER: "price_s_usd", STRIPE_PRICE_PROFESSIONAL: "price_p_usd", STRIPE_PRICE_BUSINESS: "price_b_usd",
  STRIPE_PRICE_STARTER_EUR: "price_s_eur", STRIPE_PRICE_PROFESSIONAL_EUR: "price_p_eur", STRIPE_PRICE_BUSINESS_EUR: "price_b_eur",
  STRIPE_BILLING_CURRENCIES: "usd,eur",
};

interface Opts {
  profile?: Record<string, unknown>;
  customerCurrency?: string | null;
  customerLookupFails?: boolean;
  env?: Record<string, string>;
  priceCurrency?: string;
}

function harness(o: Opts = {}) {
  const created: Array<Record<string, any>> = [];
  const profile = { stripe_customer_id: null, stripe_subscription_id: null, email: "owner@example.com", full_name: "Owner", role: "owner", trial_used_at: null, trial_state: "none", billing_currency: null, ...o.profile };
  const table = (data: unknown) => {
    const chain: any = { select: () => chain, eq: () => chain, neq: () => chain, is: () => chain, limit: () => chain, update: () => chain, upsert: () => chain,
      maybeSingle: async () => ({ data }), then: (r: any) => Promise.resolve({ data: Array.isArray(data) ? data : [] }).then(r) };
    return chain;
  };
  const admin: any = {
    from: (name: string) => table(name === "profiles" ? profile : name === "plan_onboarding_config" ? { trial_mode: "none" } : null),
  };
  const env = o.env ?? ENV;
  const deps: OnboardingDeps = {
    admin,
    stripe: {
      subscriptions: { list: async () => ({ data: [] }) },
      customers: {
        create: async () => ({ id: "cus_new" }),
        retrieve: async () => { if (o.customerLookupFails) throw new Error("boom"); return { id: "cus_1", currency: o.customerCurrency ?? null }; },
      },
      prices: { retrieve: async (id: string) => ({ tax_behavior: "exclusive", currency: o.priceCurrency ?? (id.endsWith("eur") ? "eur" : "usd") }) },
      promotionCodes: { list: async () => ({ data: [] }) },
      checkout: { sessions: { retrieve: async () => ({ status: "open" }), create: async (params: any) => { created.push(params); return { id: "cs_1aaaaaaaa", status: "open", url: "https://checkout.stripe.com/c/pay/cs_1" }; } } },
    },
    limiter: { hit: async () => ({ allowed: true, retryAfter: 0 }) },
    readEnv: (k: string) => env[k],
    siteUrl: "https://vireek.test",
    now: () => 1_800_000_000_000,
  } as unknown as OnboardingDeps;
  return { deps, created };
}

const run = (h: ReturnType<typeof harness>, extra: Record<string, unknown> = {}) =>
  runOnboardingCheckout(h.deps, { userId: USER, planId: "starter", billing: "monthly", ...extra });

describe("priceEnvName with currency", () => {
  it("USD (default) is unchanged; other currencies append the code", () => {
    expect(priceEnvName("starter", "monthly")).toBe("STRIPE_PRICE_STARTER");
    expect(priceEnvName("starter", "annual", "eur")).toBe("STRIPE_PRICE_STARTER_ANNUAL_EUR");
  });
});

describe("onboarding checkout currency", () => {
  it("no currency anywhere -> the existing USD price and automatic locale", async () => {
    const h = harness();
    const r = await run(h);
    expect(r.status).toBe(200);
    expect(h.created[0].line_items[0].price).toBe("price_s_usd");
    expect(h.created[0].locale).toBe("auto");
  });

  it("an explicit, enabled and priced currency is used, with the matching Checkout language", async () => {
    const h = harness();
    await run(h, { currency: "eur", language: "de-DE" });
    expect(h.created[0].line_items[0].price).toBe("price_s_eur");
    expect(h.created[0].locale).toBe("de");
  });

  it("a currency that is not enabled is refused before any session exists (never a silent USD charge)", async () => {
    const h = harness({ env: { ...ENV, STRIPE_BILLING_CURRENCIES: "usd" } });
    const r = await run(h, { currency: "eur" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("currency_unavailable");
    expect(h.created).toHaveLength(0);
  });

  it("an enabled currency whose price secret is missing is refused", async () => {
    const env = { ...ENV }; delete env.STRIPE_PRICE_STARTER_EUR;
    const h = harness({ env });
    expect((await run(h, { currency: "eur" })).body.code).toBe("currency_unavailable");
  });

  it("a saved preference is used when still offered, and falls back to USD when not", async () => {
    const h1 = harness({ profile: { billing_currency: "eur" } });
    await run(h1);
    expect(h1.created[0].line_items[0].price).toBe("price_s_eur");
    const h2 = harness({ profile: { billing_currency: "eur" }, env: { ...ENV, STRIPE_BILLING_CURRENCIES: "usd" } });
    await run(h2);
    expect(h2.created[0].line_items[0].price).toBe("price_s_usd");
  });

  it("the Stripe customer's currency lock wins over a saved preference", async () => {
    const h = harness({ profile: { stripe_customer_id: "cus_1", billing_currency: "usd" }, customerCurrency: "eur" });
    await run(h);
    expect(h.created[0].line_items[0].price).toBe("price_s_eur");
  });

  it("asking for another currency than the lock is refused", async () => {
    const h = harness({ profile: { stripe_customer_id: "cus_1" }, customerCurrency: "usd" });
    const r = await run(h, { currency: "eur" });
    expect(r.status).toBe(409);
    expect(r.body.code).toBe("currency_locked");
    expect(h.created).toHaveLength(0);
  });

  it("a failed customer lookup does not block the checkout (Stripe itself still enforces the lock)", async () => {
    const h = harness({ profile: { stripe_customer_id: "cus_1" }, customerLookupFails: true });
    expect((await run(h)).status).toBe(200);
  });

  it("with automatic tax on, a price whose currency does not match its secret name is blocked", async () => {
    const h = harness({ env: { ...ENV, STRIPE_AUTOMATIC_TAX: "true" }, priceCurrency: "gbp" });
    const r = await run(h, { currency: "eur" });
    expect(r.status).toBe(500);
    expect(h.created).toHaveLength(0);
  });
});
