# Shadow Mode progress emails (day 1 / 3 / 7)

- Scheduler: `shadow-digest` hourly with header `x-shadow-cron-secret` (unchanged). Each tick examines at most 100 trials, stops after 45 s.
- Day 1 / 3: sent once the trial reaches that day; if several are overdue only the latest is sent, older ones are marked superseded.
- Day 7: sent only after the trial is `completed` AND a `shadow_reports` row exists; includes the estimate range, always labelled "not realized revenue".
- Recipient: the account owner's own profile e-mail, in `profiles.preferred_language` (9 languages, English fallback). Never a caller.
- Failures: claim released, back-off 30 min doubling to 12 h, max 6 attempts (`digest_attempts`, `digest_retry_at`); audit rows `digest_failed` / `digest_skipped` in `shadow_events`.
- A trial whose owner has no valid e-mail is skipped once (audited), not retried.
- Rollback: see the header of `supabase/migrations/20290404000000_shadow_digest_hardening.sql`.
- [COUNSEL] These are lifecycle/progress messages with no unsubscribe link; confirm whether a preference link is required for your regions.
