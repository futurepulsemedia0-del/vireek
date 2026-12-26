# Emergency flag pipeline (flag_emergency_call)

How a call becomes `calls.is_emergency = true` and how the owner / on-call person is told.

## Detection (three layers)
1. Model tool `flag_emergency_call` (`vapi-webhook` → `toolFlagEmergencyCall` → `_shared/emergency/flagEmergencyCall.ts`; pure decisions in `emergencyFlag.ts`).
2. Deterministic override on any tool call (`vertical-ai/runtime.ts: applyEmergencyOverride`, rules in `vertical-ai/emergencyRules.ts`).
3. Post-call safety net on caller turns (`_shared/emergency/postCallSafetyNet.ts`, end-of-call report).
   `POST_CALL_EMERGENCY_NET`: unset/`enforce` sets the flag, `report` logs `emergency_detected_post_call` only, `off` disables.

## Notification and escalation
- Dashboard notification: triggers on `calls` (`…notifications_and_audit_log.sql` INSERT, `…calls_emergency_update_notification.sql` false→true UPDATE). One notification per call.
- On-call SMS/voice: `escalate-emergency`. Idempotent per call: `emergency_escalated_at` = started, `emergency_escalation_completed_at` = finished. `force: true` re-sends on purpose.
- Automatic hand-off from the webhook: `EMERGENCY_AUTO_ESCALATE=on` (default off, claim in `calls.emergency_dispatched_at`). Turn it on ONLY if no Database Webhook / Zapier / Vapi tool already calls `escalate-emergency`.
- Recovery: `emergency-escalation-sweep` (cron every 1-2 min, active only with `EMERGENCY_AUTO_ESCALATE=on`). Picks calls flagged in the last hour, at least 90 s old, not finished, max 3 attempts, 20 per run:
  - never started → dispatched normally;
  - started more than 90 s ago but not finished (process died) → re-run with `force: true` (at-least-once: the on-call person may get a second page).

## Env
| Name | Effect |
|---|---|
| `POST_CALL_EMERGENCY_NET` | `enforce` (default) / `report` / `off` |
| `EMERGENCY_AUTO_ESCALATE` | `on` enables webhook hand-off and the sweep |
| `ESCALATION_REQUIRE_SECRET` | `on` makes `escalate-emergency` return 503 when `ESCALATION_WEBHOOK_SECRET` is unset |
| `ESCALATION_WEBHOOK_SECRET` | optional `X-Webhook-Secret` check (also sent by the hand-off) |
| `CRON_SECRET` | required by the sweep (fails closed) |

## Cron (SQL editor, like escalation-tick)
```sql
select cron.schedule('emergency-escalation-sweep-every-2-min', '*/2 * * * *', $$
  select net.http_post(
    url := '<project-ref>.supabase.co/functions/v1/emergency-escalation-sweep',
    headers := jsonb_build_object('Authorization', 'Bearer <service-role-key>', 'X-Cron-Secret', '<CRON_SECRET>'));
$$);
```

## Rollout
1. Apply migrations; deploy `vapi-webhook`, `escalate-emergency`, `emergency-escalation-sweep`.
2. `POST_CALL_EMERGENCY_NET=report`; review `emergency_detected_post_call` logs; then remove the secret.
3. Staging: `EMERGENCY_AUTO_ESCALATE=on`, one test call; expect one SMS, `emergency_dispatched_at`, `emergency_escalated_at` and `emergency_escalation_completed_at` set; a second flag sends nothing.

## Rollback
`POST_CALL_EMERGENCY_NET=off`, `EMERGENCY_AUTO_ESCALATE` unset, `DROP TRIGGER trigger_notify_emergency_call_on_update ON public.calls;`. The columns are additive and can stay.

## Logs to watch
`emergency_detected_post_call`, `emergency_auto_escalation` (`result`: sent / already_dispatched / failed), `emergency_escalation_sweep` (`exhausted > 0` means a call hit 3 failed attempts: page by hand; also appears when the owner paused the "after-hours-emergency-escalation" automation), `emergency_escalation_claim_unavailable` (migration missing).
