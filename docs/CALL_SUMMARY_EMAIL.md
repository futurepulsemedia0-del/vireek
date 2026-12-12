# Call summary email

After every finished call the account owner gets one email with the call summary, and, if they opted in, so do the active team members of that account.

## How it works

1. `calls` row gets `duration_seconds` for the first time -> trigger `enqueue_call_summary_email()` inserts ONE row in `call_summary_emails` (UNIQUE `call_id`). It never raises, and it does nothing unless flag `call_summary_email` is on for the account and the owner has not disabled the feature.
2. Cron calls `call-summary-email-sweep` every minute (`X-Cron-Secret`). It claims due rows with `claim_call_summary_emails()` (lease 5 min, `FOR UPDATE SKIP LOCKED`), re-checks the flag (kill switch), applies the owner's preferences and sends via `sendEmail`.
3. A row is delayed 2 minutes after creation so late enrichment (summary, status) is on the `calls` row before the email is built.

Email content: caller name, phone (last four digits only if the owner turned that off), time (UTC), duration, outcome, the AI summary, a link to `/dashboard/calls`. Never the transcript or the recording. The summary is cleaned first: control characters and URLs removed, 1200-character cap, HTML-escaped.

Languages: the owner's `profiles.preferred_language` (en, es, zh, hi, fr, de, ar, fa, ja; anything else falls back to English). The footer chrome comes from `email-kit/layout.ts`, which only has en and fa translations today.

## Settings

`call_summary_email_prefs` (owner only, RLS): `enabled`, `include_team`, `min_duration_seconds` (0-3600, default 10), `skip_spam`, `include_caller_phone`. Emergency calls ignore the minimum duration. UI: `CallSummaryEmailSettings` on the Settings page; hidden while the flag is off.

## Operations

| Item | Value |
|---|---|
| Flag | `call_summary_email` (off by default) |
| Cron | `call-summary-email-sweep`, every minute, `X-Cron-Secret` |
| Dry run | secret `CALL_SUMMARY_EMAIL_DRY_RUN=true`: rows are marked `skipped` / `dry_run`, nothing is sent |
| Per run | max 25 rows, 45 s budget, 10 s per send |
| Retries | backoff 4, 8, 16, 32, 60 min; after 5 attempts the row is `dead` |
| Partial success | final: recipients that got the email are never emailed again |
| Needs | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SITE_URL`, `CRON_SECRET` |

Stuck rows:

```sql
select status, count(*) from call_summary_emails group by 1;
select id, attempts, last_error from call_summary_emails where status in ('failed','dead') order by updated_at desc limit 20;
```

Kill switch: turn the flag off. Queued rows are skipped (`flag_off`), no new rows are created.

Known limits: times are shown in UTC (no per-account time zone is read); delivery is at-least-once at the provider boundary (a crash between the provider's 200 and the database update can produce one duplicate); the trigger relies on `duration_seconds` being set when a call ends.

## Tests

```bash
npx vitest run supabase/functions/_shared/call-summary-email
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/call_summary_email.test.sql
```

Erasure: both tables have `user_id`, so `erase_user_rows()` covers them.
