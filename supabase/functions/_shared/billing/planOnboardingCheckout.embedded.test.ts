import { describe, expect, it } from "vitest";
import { idempotencyKey, runOnboardingCheckout, type OnboardingDeps } from "./planOnboardingCheckout.ts";

const USER = "11111111-1111-4111-8111-111111111111";
const PK = "pk_test_51abcDEF123";
const ENV: Record<string, string> = { STRIPE_PRICE_PROFESSIONAL: "price_p", STRIPE_PRICE_STARTER: "price_s", STRIPE_PRICE_STARTER_ANNUAL: "price_sa", STRIPE_PUBLISHABLE_KEY: PK };

function harness(o: { intent?: Record<string, unknown> | null; sessions?: Record<string, any>; env?: Record<string, string>; noSecret?: boolean } = {}) {
  const created: Array<{ params: Record<string, any>; opts: Record<string, any> }> = [];
  const expired: string[] = [];
  const sessions = o.sessions ?? {};
  const rows: Record<string, unknown> = {
    profiles: { stripe_customer_id: "cus_1", stripe_subscription_id: null, email: "owner@example.com", full_name: "Owner", role: "owner", trial_used_at: null, trial_state: "none" },
    plan_onboarding: o.intent ?? null,
    plan_onboarding_config: { trial_mode: "card_required" },
    trial_claims: [],
  };
  const table = (name: string) => {
    const chain: any = {
      select: () => chain, eq: () => chain, neq: () => chain, is: () => chain, limit: () => chain,
      maybeSingle: async () => ({ data: rows[name] ?? null }),
      then: (res: any) => Promise.resolve({ data: rows[name] ?? null }).then(res),
      update: () => chain, upsert: () => chain,
    };
    return chain;
  };
  const deps: OnboardingDeps = {
    admin: { from: table },
    stripe: {
      subscriptions: { list: async () => ({ data: [] }) },
      customers: { create: async () => ({ id: "cus_1" }), retrieve: async () => ({ id: "cus_1", currency: null }) },
      prices: { retrieve: async () => ({ tax_behavior: "exclusive", currency: "usd" }) },
      promotionCodes: { list: async () => ({ data: [{ id: "promo_1" }] }) },
      checkout: {
        sessions: {
          retrieve: async (id: string) => { if (!sessions[id]) throw new Error("nope"); return sessions[id]; },
          expire: async (id: string) => { expired.push(id); return {}; },
          create: async (params: any, opts: any) => {
            created.push({ params, opts });
            const emb = params.ui_mode === "embedded";
            return { id: `cs_${created.length}`, status: "open", url: emb ? null : "https://checkout.stripe.com/c/pay/x", client_secret: o.noSecret || !emb ? null : `cs_test_${created.length}abc_secret_xyz789` };
          },
        },
      },
    },
    limiter: { hit: async () => ({ allowed: true, retryAfter: 0 }) },
    readEnv: (k) => (o.env ?? ENV)[k],
    siteUrl: "https://vireek.test",
    now: () => 1_800_000_000_000,
  };
  return { deps, created, expired };
}
const run = (h: ReturnType<typeof harness>, extra: Record<string, unknown> = {}) =>
  runOnboardingCheckout(h.deps, { userId: USER, planId: "professional", billing: "monthly", ui: "embedded", ...extra });

describe("embedded checkout", () => {
  it("creates an embedded session and returns only the client secret and the publishable key", async () => {
    const h = harness();
    const r = await run(h);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ clientSecret: "cs_test_1abc_secret_xyz789", publishableKey: PK });
    const p = h.created[0].params;
    expect(p.ui_mode).toBe("embedded");
    expect(p.return_url).toBe("https://vireek.test/onboarding/plan?checkout=success&session_id={CHECKOUT_SESSION_ID}");
    expect(p.success_url).toBeUndefined();
    expect(p.cancel_url).toBeUndefined();
    expect(p.allow_promotion_codes).toBeUndefined();
  });
  it("keeps price, metadata, client_reference_id, trial and renewal text identical to hosted", async () => {
    const h = harness();
    await run(h);
    const p = h.created[0].params;
    expect(p.line_items).toEqual([{ price: "price_p", quantity: 1 }]);
    expect(p.client_reference_id).toBe(USER);
    expect(p.metadata).toEqual({ supabase_user_id: USER, plan_id: "professional", billing: "monthly", source: "onboarding" });
    expect(p.subscription_data.metadata).toEqual(p.metadata);
    expect(p.subscription_data.trial_period_days).toBe(14);
    expect(p.custom_text.submit.message).toMatch(/renews automatically/);
  });
  it("collects full name, business name and phone, as the Payment Link did", async () => {
    const h = harness();
    await run(h);
    const p = h.created[0].params;
    expect(p.custom_fields.map((f: any) => f.key)).toEqual(["full_name", "business_name"]);
    expect(p.phone_number_collection).toEqual({ enabled: true });
  });
  it("a valid promo becomes a discount; none leaves Stripe's own promo box off", async () => {
    const h = harness();
    await run(h, { promoCode: "SPRING10" });
    expect(h.created[0].params.discounts).toEqual([{ promotion_code: "promo_1" }]);
    const h2 = harness();
    await run(h2);
    expect(h2.created[0].params.discounts).toBeUndefined();
  });
  it("hosted mode is unchanged: url, success/cancel, allow_promotion_codes", async () => {
    const h = harness();
    const r = await runOnboardingCheckout(h.deps, { userId: USER, planId: "professional", billing: "monthly" });
    expect(r.body).toEqual({ url: "https://checkout.stripe.com/c/pay/x" });
    const p = h.created[0].params;
    expect(p.ui_mode).toBeUndefined();
    expect(p.success_url).toBe("https://vireek.test/onboarding/plan?checkout=success");
    expect(p.cancel_url).toBe("https://vireek.test/onboarding/plan?checkout=cancelled");
    expect(p.allow_promotion_codes).toBe(true);
  });
  it("fails closed when the publishable key is missing or malformed", async () => {
    for (const key of [undefined, "sk_test_secret", "pk_nope", ""]) {
      const h = harness({ env: { ...ENV, ...(key === undefined ? { STRIPE_PUBLISHABLE_KEY: "" } : { STRIPE_PUBLISHABLE_KEY: key }) } });
      const r = await run(h);
      expect(r.status).toBe(500);
      expect(r.body.code).toBe("not_configured");
      expect(h.created).toHaveLength(0);
    }
  });
  it("never leaks a secret key through the response", async () => {
    const r = await run(harness({ env: { ...ENV, STRIPE_PUBLISHABLE_KEY: "sk_live_abcdef" } }));
    expect(JSON.stringify(r.body)).not.toMatch(/sk_(live|test)/);
  });
  it("returns an error, not an empty form, when Stripe gives no client secret", async () => {
    const r = await run(harness({ noSecret: true }));
    expect(r.status).toBe(502);
  });
  it("reuses an open EMBEDDED session for the same plan and cycle", async () => {
    const h = harness({ intent: { plan: "professional", billing: "monthly", checkout_session_id: "cs_old" }, sessions: { cs_old: { id: "cs_old", status: "open", ui_mode: "embedded", client_secret: "cs_test_old_secret_abc" } } });
    const r = await run(h);
    expect(r.body).toEqual({ clientSecret: "cs_test_old_secret_abc", publishableKey: PK, reused: true });
    expect(h.created).toHaveLength(0);
  });
  it("an older HOSTED session is replaced (and expired), never handed to the embedded page", async () => {
    const h = harness({ intent: { plan: "professional", billing: "monthly", checkout_session_id: "cs_old" }, sessions: { cs_old: { id: "cs_old", status: "open", ui_mode: "hosted", url: "https://checkout.stripe.com/c/pay/old" } } });
    const r = await run(h);
    expect(h.created).toHaveLength(1);
    expect(r.body.clientSecret).toBeTruthy();
    expect(h.expired).toEqual(["cs_old"]);
  });
  it("a promo typed on the embedded page forces a fresh session instead of reusing the open one", async () => {
    const h = harness({ intent: { plan: "professional", billing: "monthly", checkout_session_id: "cs_old" }, sessions: { cs_old: { id: "cs_old", status: "open", ui_mode: "embedded", client_secret: "cs_test_old_secret_abc" } } });
    const r = await run(h, { promoCode: "SPRING10" });
    expect(h.created).toHaveLength(1);
    expect(r.body.clientSecret).not.toBe("cs_test_old_secret_abc");
    expect(h.expired).toEqual(["cs_old"]);
  });
  it("a completed session still means 'processing'", async () => {
    const h = harness({ intent: { plan: "professional", billing: "monthly", checkout_session_id: "cs_old" }, sessions: { cs_old: { id: "cs_old", status: "complete" } } });
    expect((await run(h)).body).toEqual({ processing: true });
  });
  it("embedded and hosted use different idempotency keys; the hosted key is unchanged", () => {
    const a = idempotencyKey(USER, "starter", "annual", true, null, 1_800_000_000_000);
    const b = idempotencyKey(USER, "starter", "annual", true, null, 1_800_000_000_000, "embedded");
    expect(a).toBe(`onb:${USER}:starter:annual:1:-:${Math.floor(1_800_000_000_000 / 600_000)}`);
    expect(b).toBe(`${a}:emb`);
  });
  it("starter annual uses the annual price secret", async () => {
    const h = harness();
    await run(h, { planId: "starter", billing: "annual" });
    expect(h.created[0].params.line_items[0].price).toBe("price_sa");
  });
});
