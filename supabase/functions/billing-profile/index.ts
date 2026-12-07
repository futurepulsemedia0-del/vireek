// supabase/functions/billing-profile/index.ts
//
// Billing profile for Vireek's OWN subscription (account owner only). One authenticated POST endpoint with an `action`:
//
//   state             -> offered currencies, saved preference, Stripe currency lock, invoice language, tax IDs
//   set_preferences   -> { currency?, language? }  saves the preference; sets the Stripe customer's invoice language
//   add_tax_id        -> { type, value }           B2B: adds a tax ID to the Stripe customer (Stripe validates it)
//   remove_tax_id     -> { id }
//
// No tax rate or tax rule lives here: Stripe Tax decides tax; this only collects the customer's IDs and language.
// Deploy:  supabase functions deploy billing-profile
// Secrets: STRIPE_SECRET_KEY (existing), STRIPE_AUTOMATIC_TAX (existing), STRIPE_BILLING_CURRENCIES (new, optional, default "usd"),
//          STRIPE_PRICE_<PLAN>[_ANNUAL][_<CUR>] for every enabled currency (see _shared/billing/currencyPricing.ts).

import Stripe from "npm:stripe@17.4.0";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { isAutomaticTaxEnabled } from "../_shared/billing/stripeTax.ts";
import { PURCHASABLE_PLANS } from "../_shared/billing/planCatalog.ts";
import { normalizeCurrency, parseEnabledCurrencies, priceEnvNameFor, type BillingCurrency } from "../_shared/billing/currencyPricing.ts";
import { MAX_TAX_IDS, TAX_ID_TYPES, checkTaxIdInput, invoiceLocaleFor, toTaxIdView } from "../_shared/billing/billingProfile.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly code: string) {
    super(message);
  }
}

const log = (event: string, data: Record<string, unknown> = {}) => console.log(JSON.stringify({ event, ...data }));

/** A currency is offered only when EVERY plan has a monthly price secret for it. */
function offeredCurrencies(): BillingCurrency[] {
  const enabled = parseEnabledCurrencies(Deno.env.get("STRIPE_BILLING_CURRENCIES"));
  return enabled.filter((c) => PURCHASABLE_PLANS.every((p) => Boolean(Deno.env.get(priceEnvNameFor(p.priceEnv, "monthly", c)))));
}

async function currentCustomer(stripe: Stripe, customerId: string | null): Promise<Stripe.Customer | null> {
  if (!customerId) return null;
  try {
    const c = await stripe.customers.retrieve(customerId);
    return "deleted" in c && c.deleted ? null : (c as Stripe.Customer);
  } catch (err) {
    if ((err as { code?: string }).code === "resource_missing") return null;
    throw err;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse({ error: "Method not allowed" }, 405);

  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) throw new HttpError(401, "Missing Authorization header.", "UNAUTHENTICATED");

    const admin = createClient(Deno.env.get("SUPABASE_URL") ?? "", Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", { auth: { persistSession: false } });
    const { data: userData, error: userError } = await admin.auth.getUser(jwt);
    if (userError || !userData?.user) throw new HttpError(401, "Invalid or expired session.", "UNAUTHENTICATED");

    const body = (await req.json().catch(() => ({}))) as { action?: string; currency?: unknown; language?: unknown; type?: unknown; value?: unknown; id?: unknown };

    const { data: owner } = await admin
      .from("profiles")
      .select("id, role, email, full_name, stripe_customer_id, billing_currency, billing_locale")
      .eq("id", userData.user.id)
      .maybeSingle();
    if (!owner) throw new HttpError(404, "Profile not found.", "NO_PROFILE");
    // Billing identity is the owner's. Team members never reach it, even with can_view_billing.
    if (owner.role !== "owner") throw new HttpError(403, "Only the account owner can manage the billing profile.", "OWNER_ONLY");

    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeSecretKey) throw new HttpError(500, "Billing is not configured yet.", "NOT_CONFIGURED");
    const stripe = new Stripe(stripeSecretKey, { apiVersion: "2024-11-20.acacia" });

    const ensureCustomer = async (): Promise<string> => {
      if (owner.stripe_customer_id) return owner.stripe_customer_id as string;
      const customer = await stripe.customers.create(
        { email: owner.email ?? undefined, name: owner.full_name ?? undefined, metadata: { supabase_user_id: owner.id } },
        { idempotencyKey: `cust:${owner.id}` },
      );
      await admin.from("profiles").update({ stripe_customer_id: customer.id }).eq("id", owner.id).is("stripe_customer_id", null);
      owner.stripe_customer_id = customer.id;
      return customer.id;
    };

    const stateOf = async () => {
      const customer = await currentCustomer(stripe, owner.stripe_customer_id as string | null);
      const taxIds = customer ? (await stripe.customers.listTaxIds(customer.id, { limit: MAX_TAX_IDS + 5 })).data.map(toTaxIdView).filter((t) => t !== null) : [];
      return {
        offeredCurrencies: offeredCurrencies(),
        preferredCurrency: normalizeCurrency(owner.billing_currency),
        lockedCurrency: normalizeCurrency(customer?.currency),
        invoiceLocale: owner.billing_locale ?? null,
        taxIds,
        maxTaxIds: MAX_TAX_IDS,
        taxIdTypes: TAX_ID_TYPES,
        automaticTaxEnabled: isAutomaticTaxEnabled(Deno.env.get("STRIPE_AUTOMATIC_TAX")),
      };
    };

    if (body.action === "state") return jsonResponse(await stateOf());

    if (body.action === "set_preferences") {
      const patch: { billing_currency?: string | null; billing_locale?: string | null } = {};

      if (body.currency !== undefined) {
        const currency = normalizeCurrency(body.currency);
        if (!currency || !offeredCurrencies().includes(currency)) throw new HttpError(400, "That currency is not available.", "CURRENCY_UNAVAILABLE");
        const customer = await currentCustomer(stripe, owner.stripe_customer_id as string | null);
        const locked = normalizeCurrency(customer?.currency);
        if (locked && locked !== currency) throw new HttpError(409, `Your account is billed in ${locked.toUpperCase()}. Contact support to change it.`, "CURRENCY_LOCKED");
        patch.billing_currency = currency;
      }

      if (body.language !== undefined) {
        const locale = invoiceLocaleFor(body.language);
        patch.billing_locale = locale; // null for languages Stripe cannot render: stored as "unset", never guessed
        if (locale) {
          const customerId = await ensureCustomer();
          await stripe.customers.update(customerId, { preferred_locales: [locale] });
        }
      }

      if (Object.keys(patch).length > 0) {
        const { error } = await admin.from("profiles").update(patch).eq("id", owner.id);
        if (error) throw new HttpError(500, "Could not save your billing preferences.", "SAVE_FAILED");
        Object.assign(owner, patch);
      }
      log("billing_profile_preferences_saved", { user_id: owner.id, fields: Object.keys(patch) });
      return jsonResponse(await stateOf());
    }

    if (body.action === "add_tax_id") {
      const check = checkTaxIdInput(body.type, body.value);
      if (!check.ok) throw new HttpError(400, check.message, "BAD_TAX_ID");
      const customerId = await ensureCustomer();
      const existing = await stripe.customers.listTaxIds(customerId, { limit: MAX_TAX_IDS + 1 });
      if (existing.data.length >= MAX_TAX_IDS) throw new HttpError(409, `You can save up to ${MAX_TAX_IDS} tax IDs.`, "TOO_MANY_TAX_IDS");
      try {
        await stripe.customers.createTaxId(customerId, { type: check.type, value: check.value });
      } catch (err) {
        const e = err as { type?: string; message?: string };
        if (e.type === "StripeInvalidRequestError") throw new HttpError(400, e.message ?? "Stripe could not accept that tax ID.", "TAX_ID_REJECTED");
        throw err;
      }
      log("billing_profile_tax_id_added", { user_id: owner.id, type: check.type }); // never log the value
      return jsonResponse(await stateOf());
    }

    if (body.action === "remove_tax_id") {
      if (typeof body.id !== "string" || !/^txi_[A-Za-z0-9]+$/.test(body.id)) throw new HttpError(400, "Unknown tax ID.", "BAD_TAX_ID");
      const customerId = owner.stripe_customer_id as string | null;
      if (!customerId) throw new HttpError(404, "Unknown tax ID.", "NOT_FOUND");
      // ownership check: the id must be one of THIS customer's tax IDs
      const ids = await stripe.customers.listTaxIds(customerId, { limit: 100 });
      if (!ids.data.some((t) => t.id === body.id)) throw new HttpError(404, "Unknown tax ID.", "NOT_FOUND");
      await stripe.customers.deleteTaxId(customerId, body.id);
      log("billing_profile_tax_id_removed", { user_id: owner.id });
      return jsonResponse(await stateOf());
    }

    throw new HttpError(400, "Unknown action.", "BAD_ACTION");
  } catch (error) {
    if (error instanceof HttpError) return jsonResponse({ error: error.message, code: error.code }, error.status);
    log("billing_profile_failed", { error: error instanceof Error ? error.message : String(error) });
    return jsonResponse({ error: "Something went wrong." }, 500);
  }
});
