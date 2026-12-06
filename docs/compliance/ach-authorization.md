# ACH authorization (Reg E / NACHA) — payment plans

Status: engineering implementation complete; **wording and policy decisions are open** (see TODO(counsel) / TODO(owner)).
Bank debit is **not offered to customers** until counsel's approved wording is released (see "Release switch").

## What is stored (table `ach_authorizations`)
| Evidence | Column |
|---|---|
| Exact text shown + version + SHA-256 | `text_body`, `text_version`, `text_sha256` |
| Timestamp, IP, user agent | `consented_at`, `consent_ip`, `consent_user_agent` |
| Schedule the customer agreed to | `terms_snapshot` |
| Bank account + Stripe mandate (incl. Stripe's own proof of acceptance) | `stripe_payment_method_id`, `stripe_mandate_id`, `mandate_acceptance`, `account_last4` |
| Copy delivered to the customer | `copy_sent_at`, `copy_channel` |
| Revocation (who, how, when, IP) | `revoked_at`, `revoked_by`, `revocation_channel`, `revocation_reason`, `revocation_ip` |
Evidence columns are immutable (trigger). Clients are read-only (RLS + column grants; the token hash is never readable).

## Flow
1. Customer opens the plan/installment link → page shows the authorization text; **Agree and pay by bank** (checkbox required) or **Pay by card** (no bank authorization).
2. POST records the consent, emails/texts a copy with a revocation link, then sends the customer to Stripe Checkout (bank only).
3. Webhook `checkout.session.completed` binds the consent to the bank account + mandate. No stored consent → the account is **not** saved for auto-charge.
4. Every off-session bank debit passes `ach_debit_authorized()` (fail closed).
5. Revocation: customer link (POST only), staff "Record a revocation request" (phone/email/in person), bank dispute, plan canceled/completed. Debits stop immediately.

## Release switch (both required)
- `STRIPE_ACH_DEBIT_ENABLED=true` (existing master switch)
- `ACH_AUTHORIZATION_APPROVED_VERSION=<version>` equal to `ACH_AUTH_TEXT_VERSION` in `supabase/functions/_shared/achAuthorization/logic.ts`. A version containing `DRAFT` can never be approved, and any wording change must bump the version, which un-approves it automatically.

## Fill-in list
| Item | Owner | Where |
|---|---|---|
| Final authorization wording (all sentences in `W` constants) | TODO(counsel) | `logic.ts` → then drop `-DRAFT` from `ACH_AUTH_TEXT_VERSION` |
| Stop-payment lead time (draft says 3 business days) | TODO(counsel) | `W.revoke` |
| Varying-amount notice: late fees can change the debit amount; decide notice timing / range-consent (Reg E §1005.10(d)) | TODO(counsel) | process + `W.varying` |
| Consumer vs. business customers (Reg E vs. NACHA corporate rules) | TODO(counsel) | wording |
| Retention period (draft: 730 days after revocation) | TODO(counsel) | `ach_authorization_retention_days()` |
| Retention vs. account-deletion / privacy requests | TODO(counsel) | policy |
| Business contact line shown in revocation text (phone/email) | TODO(owner) | `merchantContact` in `payment-plan-pay/index.ts` (currently falls back to "contact details in your messages") |
| ODFI / Stripe agreement requirements for authorization records | TODO(owner) | confirm with Stripe |

## Known limitations
- Revocation cannot recall a debit already submitted to the bank (the customer notice says so).
- Copy delivery is best effort; the staff panel warns when no copy was delivered.
- The public page is a capability link (no login); repeated submissions create at most one record per 10 minutes for identical text.

## Verify
`vitest run supabase/functions/_shared/achAuthorization src/lib/achAuthorization.test.ts` · `supabase test db` (`ach_authorization.test.sql`)
Stripe test mode: approve version env, open a plan link, agree + pay with the Financial Connections test bank, confirm a row with status `active`; revoke via the emailed link and confirm the plan shows no saved bank account and "Charge now" disappears.
