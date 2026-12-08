# North Star: candidates and input metrics

Status: DRAFT for owner decision. **No figures in this file**; every number comes from the live database. No SQL was run while writing this (no database available). Column names below were read from the repo's migrations, not from a live schema: `[VERIFY]` against the real DB before building anything.

Related (read first, do not duplicate): `docs/analytics/north-star.md` (v1 already defines and ships a tree for candidate A, in `/staff/growth`), `docs/ANALYTICS_METRICS.md` (customer and founder KPIs), `docs/strategy/moat-metrics.md`.

**Selected North Star:** TODO(owner): choose A, B or C, or reject all three. Note that A is already live as the v1 definition; choosing B or C means changing that doc and card.

## Rules shared by all three

- Ratios are ratio-of-sums; no data = `null`, never 0. Weeks are UTC, Monday start. Headline excludes the current partial week.
- Eligible account: `profiles` row with `is_staff` false and `is_synthetic_tenant` false (same rule as `north_star_calls_v`).
- Money is integer cents; currency is assumed USD `[VERIFY]` (`invoice_payments` has no currency column).
- Read only through a staff-only `SECURITY DEFINER` RPC returning aggregates (existing pattern: `staff_north_star_tree`, `staff_moat_metrics`).

## Candidate A: Kept appointments from voice calls per week

| | |
| --- | --- |
| Formula | count of `jobs` with `job_status = 'completed'` and `jobs.call_id` -> `calls.vapi_call_id IS NOT NULL`, per week of the call |
| Source | `jobs`, `calls`, `profiles` (already built: `north_star_jobs_v`, `north_star_weekly_v`) |
| Measures | Outcome of the voice product only |
| Weakness | Blind to customers who use Vireek without the voice agent; `jobs.call_id` does not prove the agent booked it |

Input tree: handled calls x booking rate x keep rate; account reach (accounts with >= 1 kept / accounts with handled calls). Definitions: `docs/analytics/north-star.md` section 3.

## Candidate B: Collected revenue on completed jobs, net of refunds, per week

| | |
| --- | --- |
| Formula | `sum(invoice_payments.amount_cents) - sum(invoice_refunds.amount_cents)`, on non-void `invoices` linked by `invoices.job_id` to a `jobs` row with `job_status = 'completed'`; week of `paid_at` (payments) and `refunded_at` (refunds) |
| Source | `invoice_payments`, `invoice_refunds`, `invoices`, `jobs`, `profiles` |
| Measures | Money customers actually received through jobs recorded in Vireek |
| Weakness | Lags the visit; grows with price and job size, not only with value delivered; no currency column; also counts jobs unrelated to the voice agent |

Input tree: active accounts (>= 1 completed job in week) x completed jobs per active account x invoiced share of completed jobs x collected share of invoiced (collected / `invoice_total_cents`) x average job value.
Notes: `ANALYTICS_METRICS.md` says refunds are not netted in AR; `invoice_refunds` exists in `20270402000000_invoice_detail.sql`, so netting is possible `[VERIFY]` it is populated in production. Invoices with no `job_id` are excluded by this formula; decide in TODO(owner) whether to include them.

## Candidate C: Verified recovered revenue per week

| | |
| --- | --- |
| Formula | `sum(revenue_recovery_events.recovered_amount_cents)` where `status = 'recovered'`, week of `resolved_at` |
| Strict variant | only rows with `recovered_job_id` whose job has a payment in `invoice_payments` |
| Source | `revenue_recovery_events` (migration `20260922000000_missed_revenue_recovery_ledger.sql`), optionally `jobs`, `invoice_payments` |
| Measures | Revenue that would have been lost (missed call, unaccepted quote) and was won back; closest to the "what Vireek earned for you" story |
| Weakness | Depends on customers marking entries recovered; the basis of `recovered_amount_cents` varies (`estimated_value_basis`); causality is attributed, not proven (see `CausalRoiAttributionPage`) |

Input tree: events opened (missed calls, open quotes) x share contacted x share recovered x average recovered amount; time from event to first follow-up (`last_follow_up_at`, `occurred_at`).

## Comparison to complete

| Criterion | A | B | C |
| --- | --- | --- | --- |
| Computable today from existing tables | Yes (built) | Yes | Yes |
| Moves when customer gets more value | TODO(owner) | TODO(owner) | TODO(owner) |
| Covers customers who skip the voice agent | No | Yes | Partly |
| Can be gamed by price changes alone | No | Yes | No |
| Lagging vs leading | TODO(owner) | TODO(owner) | TODO(owner) |

## What I need from you

1. Choice of North Star (A, B, C, or none): TODO(owner).
2. Whether invoices without `job_id` count in B: TODO(owner).
3. Target and review cadence: TODO(owner). No target is proposed here because no baseline is known.
4. Confirmation of the `[VERIFY]` items against production.

## Changelog

- v0 draft: three candidates, no selection.
