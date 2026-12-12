# Call summary email

After every finished call the account owner gets one email with the call summary, and, if they opted in, so do the active team members of that account.

## How it works

1. A `calls` row gets `duration_seconds` for the first time (Vapi end-of-call report, or the PBX mirror insert) -> trigger `enqueue_call_summary_email()` inserts ONE row in `call_summary_emails` (UNIQUE `call_id`, so webhook replays never add a second). It never raises, and it does nothing unless flag `call_summary_email` is on for the account and the owner has not disabled the feature.
2. Cron calls `call-summary-email-sweep` every minute (`X-Cron-Secret`). It claims due rows with `claim_call_summary_emails()` (lease 5 min, `FOR UPDATE SKIP LOCKED`), re-checks the flag (kill switch), applies the owner's preferences and sends via `sendEmail`.
3. A row is delayed 2 minutes after creation so late enrichment (summary, status) is on the `calls` row before the email is built.

Email content: caller name, phone (last four digits only if the owner turned that off), time in the business time zone (`business_regional_settings.time_zone`, UTC when unset), duration, outcome, the AI summary, a link to `/dashboard/calls`. Never the transcript or the recording. The summary is cleaned first: control characters and URLs removed, 1200-character cap, HTML-escaped. The fixed PBX line "Phone system inbound call" is not shown as a summary.

Languages: the owner's `profiles.preferred_language` (en, es, zh, hi, fr, de, ar, fa, ja; anything else falls back to English). The footer chrome comes from `email-kit/layout.ts`, which only has en and fa translations today.

## Settings

`call_summary_email_prefs` (owner only, RLS): `enabled`, `include_team`, `min_duration_seconds` (0-3600, default 10), `skip_spam`, `include_caller_phone`. Emergency calls ignore the minimum duration. UI: `CallSummaryEmailSettings` on the Settings page (i18n namespace `callSummaryEmail`, 9 languages); hidden while the flag is off.

## Operations

| Item | Value |
|---|---|
| Flag | `call_summary_email` (off by default) |
| Cron | `call-summary-email-sweep`, every minute, `X-Cron-Secret`, deployed with `--no-verify-jwt` (listed in `supabase/config.toml` via `node scripts/sync-verify-jwt.mjs write`) |
| Dry run | secret `CALL_SUMMARY_EMAIL_DRY_RUN=true`: rows are marked `skipped` / `dry_run`, nothing is sent |
| Per run | max 25 rows, 45 s budget, 10 s per send |
| Flood cap | 30 emails per account per rolling hour (emergencies up to 100); the excess is deferred 10 min per round, not dropped; rows older than 24 h are skipped as `expired` |
| Retries | backoff 4, 8, 16, 32, 60 min; after 5 attempts the row is `dead` |
| Partial success | final: recipients that got the email are never emailed again |
| Retention | finished rows older than 90 days are purged (`purge_call_summary_emails`, every 15th minute, max 1000 rows per call) |
| Needs | `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `SITE_URL`, `CRON_SECRET` |

Migrations: `20290404000000_call_summary_email.sql`, then `20290404000100_call_summary_email_hardening.sql`.

Stuck rows:

```sql
select status, count(*) from call_summary_emails group by 1;
select id, attempts, last_error from call_summary_emails where status in ('failed','dead') order by updated_at desc limit 20;
```

Kill switch: turn the flag off. Queued rows are skipped (`flag_off`), no new rows are created.

Known limits: delivery is at-least-once at the provider boundary (a crash between the provider's 200 and the database update can produce one duplicate); the trigger relies on `duration_seconds` being set when a call ends; footer chrome of the email is English for locales other than en and fa.

## Tests

```bash
npx vitest run supabase/functions/_shared/call-summary-email src/components/settings/CallSummaryEmailSettings.test.tsx
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/call_summary_email.test.sql
node scripts/check-flag-lifecycle.mjs
```

Erasure: both tables have `user_id`, so `erase_user_rows()` covers them.
