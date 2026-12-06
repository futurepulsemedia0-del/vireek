# Playbook: expansion

**Goal:** offer more capacity to healthy paying accounts that are about to run into a plan limit, before the limit blocks them.
Fill-in template: every `TODO(owner)` must be supplied by the business. Nothing here is a committed price, offer or SLA.

## Signal
Staff tab **Customers > Expansion** (`ExpansionCandidatesPanel`), backed by the staff-only RPC `staff_expansion_candidates()`
(`supabase/migrations/20290315000000_staff_expansion_candidates.sql`). Read-only, audited in `staff_audit_log`, company name and counts only.

| Dimension | Used | Limit | Source (existing) |
|---|---|---|---|
| `minutes` | `profiles.minutes_used_this_month` | `profiles.minutes_included` | call metering (`20260927000000_call_usage_metering.sql`) |
| `seats` | `plan_usage(owner, 'seats')` | `plan_effective_limit(owner, 'seats')` | plan entitlements (`20290303000000_plan_entitlements.sql`) |
| `locations` | `plan_usage(owner, 'locations')` | `plan_effective_limit(owner, 'locations')` | same |
| `phoneNumbers` | `plan_usage(owner, 'phoneNumbers')` | `plan_effective_limit(owner, 'phoneNumbers')` | same |

Context column: calls in the last 30 days (`calls.call_datetime`).

A candidate is an account with **any** dimension at or above the threshold (default 80%, the same level as the owner alert `minutes_80` in [USAGE_ALERTS](../USAGE_ALERTS.md); adjustable 50-200 in the panel). A dimension with no fixed limit (enterprise `null`) is never a signal.

Excluded by the query: non-owner profiles, non-`active` status, canceled subscriptions, any `dunning_stage` > 0, and the `free` effective tier (trial / free is a conversion question, not expansion).

Positive confirmation (optional, read in the account detail via `staff_success_overview()`): a non-detractor NPS (`nps_responses`, fresh for `NPS_FRESH_DAYS = 90`), and healthy adoption of `success_feature_catalog` features. Neither is part of the query.

## Trigger
| Condition | Response time |
|---|---|
| Any dimension >= threshold | TODO(owner): first touch within N business days |
| Dimension >= 100% (over the limit; existing items are grandfathered, new additions are refused with `PLAN_LIMIT`, see [ENTITLEMENTS](../ENTITLEMENTS.md)) | TODO(owner): faster than the row above |
| Seats / locations / numbers refused (`plan_limit_events`) | TODO(owner) |

Do not contact an account that is `high` / `medium` risk ([at-risk](./at-risk.md)) or in dunning with an upsell. Fix that first.

## Owner
TODO(owner): role that owns expansion conversations (the repo has only `profiles.is_staff`, no finer CS role).

## Actions
1. Open the candidate in the account detail and read the health band, NPS and recent activity.
2. If any risk or billing problem exists, stop and use [at-risk](./at-risk.md) / `churn-save` instead.
3. Pick the matching offer for the dimension that triggered (minutes / seats / locations / numbers). Available add-ons and prices: TODO(owner). Do not quote anything not listed in `src/lib/pricing.ts`.
4. Send the message template below, then record the outcome in your CS notes system (none exists in the repo). **[VERIFY]**
5. Plan or module changes go through `manage-subscription-plan` and `/staff/entitlements`; never edit entitlement columns by hand on a tenant.

## Message templates (all copy TODO(owner))
| Trigger | Subject | Body |
|---|---|---|
| Minutes near limit | TODO(owner) | TODO(owner) |
| Seats near limit | TODO(owner) | TODO(owner) |
| Locations near limit | TODO(owner) | TODO(owner) |
| Numbers near limit | TODO(owner) | TODO(owner) |
| Over limit / addition refused | TODO(owner) | TODO(owner) |

Legal or pricing wording in any template: TODO(counsel). Use the account's language; do not include usage numbers you have not read in the panel.

## Success metric
TODO(owner): e.g. share of contacted candidates that change plan or add capacity within N days. No stored baseline and no stored contact history exist, so capture a baseline before judging this playbook.

## What the owner must supply
Response times, owner role, offers and prices, the four-plus message templates, success target, and whether the panel should also exclude accounts younger than N days (not done; no value was invented).
