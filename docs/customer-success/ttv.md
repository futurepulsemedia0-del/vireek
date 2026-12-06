# Playbook: time-to-value

**Goal:** get a new account to its first real value quickly, and catch accounts that stall before they get there.
Fill-in template: every `TODO(owner)` must be supplied by the business.

## Signal
Per-account milestone times come from the view `account_ttv_v` (`supabase/migrations/20290305000000_onboarding_ttv.sql`), shown in **Customers > Onboarding** (`TtvCard`) through the staff-only RPC `staff_ttv_overview()`. Times are measured from `profiles.created_at` (signup).

| # | Milestone | Reached when (code-defined) |
|---|---|---|
| 1 | `setup_completed` | `profiles.onboarding_completed` became true (timestamp from `account_milestone_events`) |
| 2 | `number_connected` | `business_profile` has both `vapi_phone_number_id` and `vapi_assistant_id` |
| 3 | `first_test_call` | `first_call_sessions.answered_at` |
| 4 | `first_real_call` | first `calls` row with `duration_seconds` >= 20 that is not the guided test call |
| 5 | `first_job_booked` | first `jobs` row linked to a real (non-test) call |

Accounts created before the migration have no timestamp for milestones 1-2: they count as reached with an unknown time and are left out of the median / p90. Nothing is back-filled.

### First-value event
**Definition: TODO(owner).** Choose one milestone as "first value". Options already measured: `first_real_call` (an answered real call) or `first_job_booked` (a booked job). Suggested reading of the request: first answered call **or** first booked job, whichever happens first; the repo does not compute that combined event today (it is `least(first_real_call_at, first_job_booked_at)` if you decide so).

### Target
| Item | Target (days from signup) |
|---|---|
| First-value target | TODO(owner) |

## Trigger
Stall alerts (`ttv_stall_alerts`, one active alert per account and milestone) are raised by `ttv_evaluate_stalls()` (hourly via pg_cron when installed, otherwise schedule it externally) when the **next** milestone is overdue: time since the account's last progress > the milestone's `stall_hours`, while the account is `active`, not canceled and inside the watch window (`ttv_settings.watch_days`). Alerts resolve automatically when the milestone is reached or the account leaves the watched set.

Seeded defaults in `ttv_milestone_config` (code-defined starting values; edit in the card via `staff_ttv_config_set`; they are not a committed customer SLA, owner to confirm: TODO(owner)):

| Milestone | `stall_hours` seeded |
|---|---|
| `setup_completed` | 24 |
| `number_connected` | 72 |
| `first_test_call` | 48 |
| `first_real_call` | 168 |
| `first_job_booked` | 336 |

Watch window default: 60 days (`ttv_settings.watch_days`, 7-365).

**Known difference from a target-days SLA:** stall hours count from the last progress, not from signup. An account that moves slowly but never stalls will not alert even if it passes the first-value target above. A signup-based first-value alert needs the target from the table above; not built because no target was provided.

## Owner
TODO(owner): role that acknowledges alerts (`staff_ttv_alert_ack`). Response time: TODO(owner).

## Actions
1. Open the card, pick the signup window, read reached counts and median / p90 per milestone.
2. For each open alert, open the account (audited) and see which milestone it is stuck before.
3. Contact the owner with the matching message: TODO(owner) (setup, number, test call, first real call, first booking).
4. Acknowledge the alert. It closes itself when the milestone is reached.
5. Review thresholds quarterly in the card; changes are audited.

## Success metric
Median and p90 of `first-value event` time for each signup cohort (as shown in the card), against the target above: TODO(owner). A baseline must be captured before judging changes.
