# Multi-currency and tax IDs for Vireek's own subscriptions

Scope: what Vireek charges ITS customers for plans. Not the invoices an owner sends to their own customers (`profiles.invoice_currency`).
No price, FX rate or tax rate is stored in this repo: prices are Stripe Prices, tax is Stripe Tax.

## Gap list (audit, verified in the repo)

| # | Gap | Status |
|---|---|---|
| G1 | Price ids come only from `STRIPE_PRICE_<PLAN>[_ANNUAL]`: no currency dimension, USD implied. | Fixed: `_shared/billing/currencyPricing.ts` (`STRIPE_PRICE_<PLAN>[_ANNUAL]_<CUR>`). |
| G2 | `planIdFromPriceId` knew only the monthly USD secrets. Annual prices already fell back to checkout metadata; any new currency would too, and a scheduled downgrade (price flips, metadata does not) could mis-sync the plan. | Fixed: it checks every period and currency variant. |
| G3 | Plan switch on an existing subscription (`create-checkout-session`, `manage-subscription-plan` preview/apply/state) always used the USD price; Stripe rejects a switch to another currency. | Fixed: uses the subscription's own currency. |
| G4 | Checkout never considered the Stripe customer's currency lock. | Fixed: lock wins; a contradicting request is a 409, never a silent change. |
| G5 | A missing price for a requested currency could only fail somewhere in Stripe. | Fixed: 409 `currency_unavailable`; no silent USD fallback. |
| G6 | Nothing verified that a price secret is really in the currency its name says. | Fixed where the price is retrieved (always in `create-checkout-session`; with `STRIPE_AUTOMATIC_TAX=true` in onboarding). |
| G7 | No invoice/checkout language: invoices and Checkout were English-only. | Fixed: Checkout `locale` and customer `preferred_locales` from the app language; unsupported languages stay unset. |
| G8 | Tax-ID collection existed only inside Checkout and only with `STRIPE_AUTOMATIC_TAX=true`; no way to add/see one outside it. | Fixed: `billing-profile` function + Billing card. Stripe is the only store of tax IDs. |
| G9 | `src/lib/currency.ts` converts USD prices with hard-coded approximate rates. The number shown can differ from what Stripe charges. | OPEN (owner decision). Recommended: show Stripe's own price amounts, or label converted figures as approximate. |
| G10 | `STRIPE_AUTOMATIC_TAX` was not documented in `ENVIRONMENT.md`. | Fixed (rows added). |
| G11 | Partner commissions: the ledger ignores non-USD invoices (`docs/partners/program.md`). Every EUR/GBP... subscriber earns the partner nothing. | OPEN (owner decision). Not changed here. |
| G12 | Top-up packs (`STRIPE_PRICE_TOPUP_100`) are USD-only one-time prices. | OPEN. [VERIFY] with Stripe whether a one-time Checkout in another currency is allowed for a customer already locked to a currency. |
| G13 | Plan preview for a person who has not subscribed yet shows the USD price even if they prefer EUR. | OPEN (minor). |

## Turning a currency on (nothing changes until you do)

1. In Stripe create the Prices in that currency for every plan (monthly; annual if used), tax behaviour **exclusive** (same rule as USD).
2. Add the secrets, e.g. `STRIPE_PRICE_STARTER_EUR`, `STRIPE_PRICE_PROFESSIONAL_EUR`, `STRIPE_PRICE_BUSINESS_EUR` (+ `_ANNUAL_EUR`).
3. Set `STRIPE_BILLING_CURRENCIES=usd,eur`.
4. Deploy: `supabase functions deploy billing-profile create-checkout-session manage-subscription-plan` (and the onboarding function that imports `planOnboardingCheckout`).
5. A currency appears in the Billing card only when every plan has its monthly secret.

## Tax

`STRIPE_AUTOMATIC_TAX=true` makes Checkout calculate tax with Stripe Tax and collect tax IDs. Registrations, thresholds and rates are configured in Stripe Dashboard → Tax. **TODO(owner):** configure Stripe Tax registrations. **[COUNSEL]** reverse-charge / invoice wording is not asserted anywhere in this repo.
Tax ID types offered (`billingProfile.ts`): EU VAT, UK VAT, Canada GST/HST, Australia ABN, UAE TRN, Turkey TIN, US EIN. **[VERIFY]** the type list and the Checkout / invoice language lists against Stripe's documentation.

## Invoice language

App language -> Checkout locale: en, es, fr, de, ja, zh. -> Stripe invoice language: en-US, es-ES, fr-FR, de-DE, ja-JP, zh-Hans-CN. Arabic, Persian and Hindi are not offered by Stripe for these and stay unset. **[VERIFY]** regional variants (e.g. es-419, zh-Hant) with the owner.
