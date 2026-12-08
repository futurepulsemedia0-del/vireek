# Refund & Cancellation: actual behaviour (draft)

**Status:** DRAFT, not reviewed. Describes what the billing code does today. Billing logic was not changed. Public page: `/refund-policy` (`src/pages/RefundPolicyPage.tsx`, text in `src/components/sections/RefundPolicyContent.tsx`).
**Review needed:** TODO(counsel) before the public page is republished. `src/lib/legalDocs/billingTerms.ts` is still marked `pending-counsel`.
**Method:** static reading of the code below. Nothing was executed against Stripe or a database.

## 1. Verified behaviour

| Topic | What the code does | Evidence |
|---|---|---|
| Who can cancel | Only the account owner, for their own subscription. | `supabase/functions/manage-subscription-cancellation/index.ts` (header) |
| Cancel | Sets Stripe `cancel_at_period_end: true` and clears any pause. No refund or credit is created. Owner gets a confirmation email (best effort). An offboarding case is opened (best effort). | same file, `case "cancel"` |
| Access after cancel | Full access until `current_period_end`. When Stripe ends the subscription, the webhook sets the profile to `suspended`. | same file; `supabase/functions/stripe-webhook/index.ts`, `customer.subscription.deleted` |
| Undo | `resume` removes a scheduled cancellation or ends a pause early. | `case "resume"` |
| Pause | 1 to 3 months, Stripe `pause_collection` with `behavior: "void"`. | `case "pause"`; `PAUSE_MONTH_OPTIONS` in `src/lib/cancellation.ts` |
| Save offers | Admin-configured pause, discount or downgrade; legacy pause/win-back coupon is refused while save offers are live. Downgrade save offer applies at period end with `proration_behavior: "none"`. | same file, `accept_save_offer`, `offers` |
| Data export | CSV of customers, jobs, calls from the cancel page. | `exportAccountData` in `src/lib/cancellation.ts`; `src/pages/CancelSubscriptionPage.tsx` |
| Upgrade | Immediate. Stripe `proration_behavior: "always_invoice"`, `payment_behavior: "error_if_incomplete"`: the prorated difference is invoiced and charged at once. Preview expires after 10 minutes and the confirmed amount must equal the charged amount. | `supabase/functions/manage-subscription-plan/index.ts` (`apply`, `PREVIEW_MAX_AGE_SECONDS`) |
| Downgrade | Scheduled for period end through a Stripe subscription schedule, `proration_behavior: "none"`. No credit or refund for the difference. Can be dropped with `cancel_scheduled`. | same file |
| Blocked changes | Not allowed while payment needs attention (`PAYMENT_ISSUE`) or while cancellation is scheduled (`CANCELLING`). Only the owner can move money. | `assertChangeable` |
| Monthly ↔ annual | Rejected with `INTERVAL_MISMATCH` ("Contact support to switch"). | same file, `computePreview` |
| Annual plans | Price per catalog is 10 × monthly (Starter 990, Professional 2490, Business 5490 per year in `src/lib/pricing.ts`). Annual checkout returns `annual_unavailable` (409) when the `STRIPE_PRICE_*_ANNUAL` secret is not set. Cancel and downgrade follow the same period-end rules as monthly: **no code path refunds or credits unused months.** | `supabase/functions/_shared/billing/pricingCatalog.ts`, `planOnboardingCheckout.ts` |
| Trial | Card-required, 14 days, 60 voice minutes for the whole trial. States: none / trialing / ended (cancelled or expired without payment) / converted (first non-zero invoice paid). | `supabase/functions/_shared/billing/trialLifecycle.ts` |
| Minute packs | 100 minutes per pack, up to 10 per purchase. A refund or dispute on the payment reverses the minutes. | `supabase/functions/_shared/billing/topup.ts`; `stripe-webhook`, `charge.refunded` |
| Refunds of Vireek subscription fees | **No code issues them.** `supabase/functions/issue-refund/index.ts` is for refunds a Vireek customer gives *their own* customers. `stripe.refunds.create` is not used anywhere in `supabase/functions`. Any subscription refund is therefore a manual action in Stripe. | grep over `supabase/functions` |

## 2. Where the public page disagreed with the code (fixed in `RefundPolicyContent.tsx`)

| Public text before | Code | Change |
|---|---|---|
| "free trial … you are not charged until you actively choose to upgrade" | Card-required 14-day trial that converts automatically. | Rewritten (section 5). |
| Upgrade "prorated for the remainder" (no timing) | Invoiced and charged immediately. | Clarified (section 6). |
| (silent) | Annual plans, owner-only, blocked changes, interval switch, pause, export, minute-pack reversal. | Added to sections 2, 3, 6, 7. |

## 3. Still inconsistent, not changed (out of scope)

- `src/locales/en/renewalDisclosure.json` (`switch`) says plan changes are "prorated on your next invoice"; the code charges at once. It also says plans renew "each month", which is wrong for annual. Owner decision whether to edit the checkout disclosure.
- `src/lib/legalDocs/billingTerms.ts` repeats "prorated for the rest of the current billing period" (accurate but silent on immediate charge).
- Page text says "Last updated: September 12, 2026". TODO(owner): update the date when counsel approves the new wording.

## 4. Statements on the public page that no code enforces

These are business policy, kept as written. TODO(counsel) to confirm, reword or remove; TODO(owner) to confirm they match practice.

1. Fees for a started period are non-refundable except as listed.
2. Refund "at our discretion" if cancelled within 7 days of the first paid subscription with "minimal use" (no definition of minimal).
3. Refund where required by consumer-protection law of the customer's jurisdiction.
4. Response to refund requests within 2 business days.
5. Refund requests by email (`ali@vireek.com`); TODO(owner) confirm the address.
6. Chargeback language (suspension, termination). Related code: `supabase/functions/stripe-dispute-webhook`.
7. "Billing errors … refunded in full" (billing terms also say report within 60 days).
8. Whether annual customers get a pro-rata refund on cancellation. Today: none by code and none promised.

## 5. TODO(counsel) terms

- Cooling-off and withdrawal rights by jurisdiction (EU/UK consumer rules, state auto-renewal laws such as California ARL), and whether they apply to B2B customers.
- Pro-rata refund rules for annual plans and for service failures (relationship to `/sla`).
- Auto-renewal and cancellation disclosure wording at checkout.
- Taxes on refunds; refund method and timing.
- Governing law, dispute process, effective date.

## 6. Open decisions for the owner

1. Is a manual refund process documented anywhere (who, in Stripe, with what record)? Not found in the repo.
2. Should annual cancellation stay "no refund"? Decide before counsel review.
3. Is the free trial currently live? The code exists; the pricing flow was not traced here.
4. Fix the checkout disclosure (section 3) to match actual charging.

## 7. How to verify

1. Read the code paths in section 1 against a Stripe test account: cancel, resume, upgrade (preview vs invoice), downgrade, pause.
2. Open `/refund-policy` and compare each bullet with section 1.
3. Run `npx vitest run src/components/sections/RefundPolicyContent.test.tsx` once dependencies are installed.
