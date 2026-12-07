# Churn forecast model (rules-v1) — NOT VALIDATED

Fill-in template. Scores are a prompt for staff to look at an account, not a prediction. Every screen shows **Model not validated**.

## What it does
Weekly (Mondays 04:00 UTC) the `churn-risk-weekly` function scores every non-canceled owner account 0-100 (higher = more risk) and stores one snapshot per account per week in `account_churn_risk` (kept 26 weeks). Staff list: `/staff/churn-risk`.

## Signals and points (code: `supabase/functions/_shared/churn-risk/scoring.ts`)
| Group (cap) | Rule | Points |
|---|---|---|
| Usage (40) | Calls in last 30 days vs the 30 before, only if the earlier window had >= 10 calls: <= 25% / <= 50% / <= 75% of before | 40 / 28 / 14 |
| | Zero calls in 30 days, earlier window under 10 calls, account >= 45 days old | 30 |
| Payment (40) | Suspended | 40 |
| | Past due (+10 if >= 2 failed payments in 90 days) | 30 (+10) |
| | Active, >= 2 / 1 failed payments in 90 days | 15 / 8 |
| Support (20) | Tickets in last 30 days: >= 6 / >= 3 | 20 / 10 |

Bands: high >= 60, medium >= 30, low below. Accounts under 14 days old show "Not enough history" unless they already have a payment problem.

## Known limits
- All thresholds and points are proposals; none was fitted to real cancellations. TODO(owner).
- High support volume is assumed to signal risk; it can also mean an engaged customer.
- Usage is call count only; seasonality (e.g. trades with quiet months) will cause false alarms.
- Failed payments come from `profiles` and from `billing_events` matched by Stripe customer id.
- Scores are never shown to customers and trigger no automatic action.

## Before removing the "not validated" label
1. Take historical weekly snapshots (or recompute from history) and compare with actual cancellations.
2. Record precision / recall and the date here. TODO(owner): choose the acceptance bar.
3. Change `MODEL_VALIDATION_LABEL` in `src/lib/churnRisk.ts` and `MODEL_VALIDATED` in `scoring.ts` in the same change.

## Setup (once per environment)
1. `supabase functions deploy churn-risk-weekly --no-verify-jwt`
2. Set the function secret `CHURN_RISK_CRON_SECRET`.
3. Set database settings `app.settings.edge_function_base_url` (same as the warranty job) and `app.settings.churn_risk_cron_secret` (same value).
4. Without pg_cron/pg_net, call the function every Monday from any scheduler with header `x-churn-secret`.
