# Revenue recognition — questions for the accountant (ASC 606 / IFRS 15)

Companion to [revenue-recognition.md](revenue-recognition.md), which already holds an engineering **proposal** and the views that implement it. This file is the opposite: **questions only, no conclusions.** Nothing here is a policy or advice. Which standard applies: TODO(accountant).

Fill the "Answer" column; changing an answer may change `supabase/migrations/20290307000000_revenue_recognition_views.sql`.

## 1. Streams found in the repo

| # | Stream | Where it is billed (verified in repo) | Covered by the views? |
|---|---|---|---|
| S1 | Subscription (monthly/annual, 14-day card-required trial) | Stripe subscription; `pricingCatalog.ts`, `trialLifecycle.ts` | Yes |
| S2 | Usage: overage minutes | `overage.ts`, invoice item on renewal | Yes |
| S3 | Usage: top-up packs | `topup.ts`, Stripe Checkout; credited as `bonus_minutes` | No (not an invoice) |
| S4 | Results Plan (base fee + per verified job meter) | `results-plan-bill`, Stripe Billing Meter; `docs/results-plan.md` | Partly |
| S5 | Payment-facilitation fee on tenant payments | `stripe-payment-webhook`; tracked by hand in `founder_cac_inputs.platform_fee_cents` | No |
| S6 | Instant-payout fee | `application_fee_amount` in `_shared/instantPayouts/stripeApi.ts`; `docs/PAY_AND_CAPITAL.md` (sandbox only) | No |
| S7 | EWA, spend-card, capital referral fees | `docs/PAY_AND_CAPITAL.md`: sandbox, no live money; referral compensation not set | No |
| S8 | Partner commissions (cost side) | `docs/PARTNER_REVENUE_SHARE.md`, `partner_commission_ledger` | No |

Not verified in the repo: other revenue (services, hardware, marketplace take rates). TODO(owner: confirm none exists or list it).

## 2. Five-step checklist per stream

For each of S1–S8 ask:

| Step | Question | Answer |
|---|---|---|
| 1 Contract | When does a contract exist (terms acceptance, trial start, first payment)? Are the order form and the terms of service one contract? | TODO(accountant) |
| 2 Obligations | What are the distinct performance obligations (platform access, minutes, support, onboarding)? Are they distinct? | TODO(accountant) |
| 3 Price | What is variable (usage, per-job fees, credits, guarantees, refunds, disputes)? What constraint applies to estimating it? | TODO(accountant) |
| 4 Allocation | Is any allocation needed (bundles, discounts, trial credits, free minutes)? Basis? | TODO(accountant) |
| 5 Recognition | Over time or at a point in time? Which measure of progress? | TODO(accountant) |

## 3. Stream-specific questions

- **S1:** Treatment of the free trial and of annual prepayments; refunds within the trial window; proration on plan change.
- **S2:** Recognise at billing or accrue unbilled usage at month end? Included-minute allowance versus overage.
- **S3:** Prepaid minutes: pattern of consumption, unused minutes (breakage), expiry terms (counsel: TODO(counsel)).
- **S4:** The 30-day guarantee, monthly cap, "never more than the flat plan" and the 14-day dispute window: do they make part of the fee variable and uncertain? When is a verified job "delivered"?
- **S5–S7:** Principal or agent for fees collected through partners (gross versus net)? When is a fee earned (payment, payout, settlement)? Which are Vireek's revenue versus pass-through?
- **S8:** Are commissions costs to obtain a contract, to be capitalised or expensed? Clawback treatment.

## 4. Cross-cutting questions

1. Which standard (US GAAP ASC 606 or IFRS 15) and which entity? TODO(accountant)
2. Contract assets and liabilities: presentation and roll-forward. TODO(accountant)
3. Refunds, credit notes, voids, uncollectible invoices (the repo does not store credit notes or voids). TODO(accountant)
4. Foreign currency: functional currency and conversion date ([fx-policy.md](fx-policy.md)). TODO(accountant)
5. Sales tax / VAT excluded from revenue ([nexus-tracking.md](nexus-tracking.md)). TODO(accountant)
6. Disclosure requirements and evidence the auditor will request. TODO(accountant)

## 5. What the owner supplies

Accountant's name and engagement date TODO(owner); signed-off answers above; final list of streams (section 1, last paragraph).
