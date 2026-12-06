# Playbook: renewal

**Goal:** know every annual renewal 120 days ahead, and reach the accounts that are likely to leave while there is still time to fix the reason.

Scope: Vireek's OWN subscription sold to customers. Not the commitments, contracts or memberships a customer has with their own clients (`commitments`, `commercial_contracts`, `agreement_renewals`, `memberships`); those are unrelated to Vireek's renewals.

Markers: **TODO(owner)** = a Vireek decision not recorded in the repo. **TODO(counsel)** = a lawyer decides. **[VERIFY]** = a fact to confirm outside the repo.

## Signal

Screen: `/staff/renewals` (`StaffRenewalsPage`, staff only). Data: `staff_renewal_forecast()`, audited in `staff_audit_log` (`explorer_list`, `metadata.view = 'renewal_forecast'`). Rules live in `src/lib/renewalForecast.ts` and are unit-tested.

**Where the date comes from.** The latest event per subscription in `subscription_facts` (status, interval, MRR, `cancel_at_period_end`) joined to the raw Stripe object in `billing_events.payload` (`current_period_end`). It is the date in the last event Vireek received, not a live Stripe read. **[VERIFY]** a date in Stripe before you quote it to a customer.

| Bucket | Days until renewal (UTC calendar days) |
|---|---|
| 30 | 0 to 30 |
| 60 | 31 to 60 |
| 90 | 61 to 90 |
| 120 | 91 to 120 |
| Date passed | below 0 (renewal already happened without an update event reaching Vireek, or payment is overdue) |
| Date unknown | no period end in the stored event |

By default the screen lists **annual** plans. Monthly plans renew every month on their own; switch to "All plans" to include them.

**Risk flag** (`assessRisk()`), computed in the browser, not stored:

| Level | Condition |
|---|---|
| `high` | cancellation scheduled for the period end, or payment problem (`past_due`, `dunning_stage` > 0, `subscription_status` not active), or usage `inactive` / `stopped` / `sharp_decline` |
| `medium` | usage `declining` |
| `unknown` | too few earlier calls to judge a trend |
| `low` | none of the above |

Usage compares calls in the last 30 days with the 30 days before, with the same windows as `staff_account_overview()` and the same cut-offs as the health score: ratio >= 0.75 stable, 0.5 to 0.74 declining, below 0.5 sharp decline. Calls 30 days = 0 is `stopped`; no calls in 60 days is `inactive`. `MIN_PRIOR_CALLS_FOR_TREND = 5` earlier calls are needed before a ratio is trusted (a proposed value, **TODO(owner)** to confirm). The 1.1 "growing" label is cosmetic.

Not listed: trialing (first charge, not a renewal), canceled and incomplete subscriptions.

## Trigger

| When | Response |
|---|---|
| Renewal enters the 120 bucket | Review the account: usage, risk, open support issues. TODO(owner): who and by when. |
| Renewal enters 90, any risk other than `low` | Personal outreach. TODO(owner): timing. |
| Renewal enters 60 or 30, `high` | Escalate to the owner of the account relationship. TODO(owner). |
| Any row in "Date passed" | Check Stripe first, never contact the customer before you know which case it is. |

The customer also receives an automatic reminder: `send-billing-notices` e-mails annual plans once, within `RENEWAL_NOTICE_DAYS = 30` days of renewal, with a cancel link. Do not duplicate it. Whether 30 days is enough is **TODO(counsel)** (`docs/compliance/renewal-disclosure.md`).

## Owner

CS owner (staff). Billing problems go to whoever owns billing first. Pricing and offers: TODO(owner). The repo has only `profiles.is_staff`, no finer role. **[VERIFY]**

## Actions

**At 120 days (prepare)**
1. Open `/staff/renewals`, note accounts that are not `low`.
2. For each: read the reasons shown, open the account in `/staff/customers` (health, NPS, adoption).
3. Record the plan for the account in your CS notes system (none exists in the repo). **[VERIFY]**

**At 90 days (talk)**
4. `medium` / `unknown`: check-in focused on the next value they have not used (see [at-risk](./at-risk.md)).
5. `high` because of usage: call, ask what changed, agree one concrete fix.
6. `high` because of payment: fix the payment first (dunning, `enforce-payment-suspension`), then usage.
7. `high` because cancellation is already scheduled: follow the cancellation and save flow; note that offers are optional and their wording is **TODO(counsel)**.

**At 60 and 30 days (confirm)**
8. Confirm in Stripe the date, amount and that the payment method is valid. **[VERIFY]**
9. Tell the customer what will happen on the renewal date only in words counsel has approved. **TODO(counsel)**
10. Any price change needs the notice in `price_change_notices` (minimum 30 days, the legal minimum is **TODO(counsel)**); see `docs/pricing/change-control.md`.

**Never**
- Offer discounts, credits or terms not approved by the owner. TODO(owner): approval rule.
- Promise anything about refunds or "no further charges" (`docs/compliance/renewal-disclosure.md`, findings 9 and 11).
- Contact a customer about renewal on the basis of a "Date passed" row alone.

## Success metric

Share of annual subscriptions due in a period that renewed (not canceled). There is no stored baseline and no risk history (the flag is computed on screen), so capture one before judging this playbook: export the 30-day bucket monthly and record the outcome. TODO(owner).

## Known limits (by design, not hidden)

- The date can be stale if Stripe's `customer.subscription.updated` event was not delivered. Such rows show as "Date passed".
- A customer with several subscriptions appears once per subscription.
- Risk is computed in the browser; there is no background job, task creation or notification.
- Only subscriptions that `growth_apply_billing_event()` matched to an account are present. The data-quality view `staff_growth_data_quality()` reports unmatched ones.
- Migration: `supabase/migrations/20290314000002_staff_renewal_forecast.sql`.
