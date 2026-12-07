/*
  # Billing profile: preferred subscription currency + invoice language

  profiles.billing_currency  the currency the OWNER prefers for Vireek's own subscription (lower-case ISO code).
                             NULL = never chosen -> the existing USD behaviour. NOT the same as profiles.invoice_currency,
                             which is the currency the owner invoices THEIR customers in (20260914090000).
  profiles.billing_locale    the Stripe invoice language (customer.preferred_locales) chosen from the app language. NULL = unset.

  These are PREFERENCES only. The server (create-checkout-session / planOnboardingCheckout / manage-subscription-plan) re-validates
  them on every checkout against STRIPE_BILLING_CURRENCIES, the configured price secrets and the Stripe customer's currency lock.
  Tax IDs are NOT stored here: Stripe's customer tax IDs are the single source of truth.

  Keep the two lists below in sync with SUPPORTED_BILLING_CURRENCIES (_shared/billing/currencyPricing.ts) and the invoice locales in
  _shared/billing/billingProfile.ts; a vitest drift test checks both.

  Idempotent: safe to run twice.
*/

-- rollback: ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_billing_currency_check, DROP CONSTRAINT IF EXISTS profiles_billing_locale_check,
--           DROP COLUMN IF EXISTS billing_currency, DROP COLUMN IF EXISTS billing_locale;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS billing_currency text,
  ADD COLUMN IF NOT EXISTS billing_locale text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_billing_currency_check' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_billing_currency_check
      CHECK (billing_currency IS NULL OR billing_currency IN ('usd', 'eur', 'gbp', 'cad', 'aud', 'aed', 'try'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'profiles_billing_locale_check' AND conrelid = 'public.profiles'::regclass) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_billing_locale_check
      CHECK (billing_locale IS NULL OR billing_locale IN ('en-US', 'es-ES', 'fr-FR', 'de-DE', 'ja-JP', 'zh-Hans-CN'));
  END IF;
END $$;

COMMENT ON COLUMN public.profiles.billing_currency IS 'Preferred currency for Vireek''s own subscription (lower-case ISO). Preference only; the server re-validates on checkout. Not invoice_currency.';
COMMENT ON COLUMN public.profiles.billing_locale IS 'Stripe invoice language chosen from the app language. NULL = unset.';

/*
  Verification queries:
    SELECT billing_currency, count(*) FROM public.profiles GROUP BY 1;          -- all NULL right after the migration
    SELECT conname FROM pg_constraint WHERE conrelid = 'public.profiles'::regclass AND conname LIKE 'profiles_billing_%';  -- 2 rows
*/
