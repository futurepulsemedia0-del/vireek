# Missed-Call Text-Back

Automatic SMS to a caller nobody answered, plus an optional callback 10 minutes later if the caller is still unreached.

## Flow
1. A call row is written. `calls.status = 'missed'` is handled by `trigger_log_call_missed`; unanswered calls stored as
   `new_lead` (`source_channel` `voice_fallback` / `carrier_reconcile`, or `is_voicemail = true`) are handled by
   `trigger_log_call_missed_unanswered`. Both emit one `call.missed` ledger event (a call never emits two).
2. `match_workflow_definitions` enrols the installed `call.missed` workflow (one run per workflow + event).
3. `workflow-engine-executor` (cron, `CRON_SECRET`, fail-closed) runs the sms step:
   `_shared/textback/service.ts` loads facts → `policy.ts` decides → `text_back_claim()` takes the per-caller cooldown atomically →
   `authorizeAgentAction('workflow_sms')` → `sendCompliantSms` (A2P, STOP/DNC, quiet hours, fraud guard) → `text_back_finish()`.
4. The callback step re-checks `callbackStillNeeded` (caller reached? booked? lead progressed?) before dialling.

## Refusal reasons (stable codes)
`disabled, no_phone, invalid_phone, own_number, ai_agent_caller, spam, stale_call, voicemail_excluded, caller_reached, already_booked, cooldown, in_flight, call_not_found`.
A refusal cancels the run (`stop_reason = text_back_skipped:<reason>` / `callback_skipped:<reason>`), so a skipped text never leads to a callback.

## Delivery guarantees
- At most one text-back per caller number per cooldown window (advisory lock + `text_back_dispatches`).
- At most once per run: a crash after the claim is recovered as `ambiguous` (never re-sent) by `workflow_recover_stuck_steps()`.
- Ledger failures never lose an SMS outcome; ingestion of calls never fails because of the trigger (exception → WARNING).

## Settings (Workflows → My Workflows)
Written only through the audited RPC `save_text_back_settings()`. No row = defaults (enabled, 60 min cooldown, 30 min max call age,
voicemail included, booking link, opt-out line, callback on, English). Message precedence: tenant message > workflow step body > localized default.

## Rollout / kill switches
- `TEXT_BACK_GATE_MODE` (edge function secret): `enforce` (default) · `shadow` (logs `text_back_shadow_would_skip`, sends exactly as before) · `off`.
- Per tenant: `text_back_settings.enabled = false`.
- Rollback: `supabase/rollbacks/20290404000000_missed_call_text_back.down.sql`.

## Behaviour changes to know about
- `test`-mode workflow runs no longer send real SMS (they return `simulated`).
- `workflow-engine-executor` now returns 500 when `CRON_SECRET` is unset (was: open).
- Steps stuck in `running` > 15 min are recovered; sms/call/webhook steps are failed as `stuck_running_ambiguous`, never re-run.
- pbx inbound calls that ring out are stored as `missed` (they were stored as `new_lead`).

## Operations
- Dashboard counts: `select text_back_stats(30)`.
- Ambiguous sends: `select * from text_back_dispatches where status = 'ambiguous'` — check the provider log for the number before contacting the caller manually.
