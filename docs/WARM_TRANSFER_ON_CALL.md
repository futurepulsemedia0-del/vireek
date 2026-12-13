# Warm transfer to the on-call person

When a caller on an emergency call (or one who asked for a human) must be handed to staff, `vapi-webhook`
(`transfer-destination-request`) picks the destination with `_shared/on-call-transfer`.

## Who gets the call

Emergency calls, first valid E.164 number wins:
1. Current member of the account's first active rotation (`on_call_schedules`, `get_current_on_call`),
   restricted to team members of the same account.
2. Legacy `business_profile.on_call_schedule` entry, evaluated in `business_profile.timezone`.
3. `escalation_rules` emergency target.
4. `escalation_rules` human_request target, only when the caller asked for a human.
5. Profile forwarding number.

Non-emergency calls never go to the on-call person: human_request target (only when asked), then forwarding number.

## Warm vs cold

Warm means the receiver hears a short spoken briefing (caller name, issue, "connecting the caller now") before the
caller is connected. It is used only when the account plan includes `warmTransfer` (Professional and up, see
`_shared/billing/entitlements.ts`), the briefing is non-empty, and the tenant is in `on` mode. Otherwise the call is
transferred cold, exactly as before. Vapi documents warm transfer modes for Twilio-backed numbers only.
Whether Vapi honours `transferPlan` inside this specific webhook response is not verified: confirm with a live test
call in shadow, then in `on`, before wider rollout.

## Rollout and kill switch

- Env `WARM_TRANSFER_ON_CALL`: `off` (default, legacy behaviour only), `shadow` (compute and record, answer with the
  legacy result), `on` (needs the per-tenant flag `warm_transfer_on_call`; other tenants stay in shadow).
- Kill switch: set the env var to `off`. It wins over the flag.

## Ledger

`warm_transfer_attempts`: one row per call (`user_id, vapi_call_id, attempt_no`), source, team member id, last four
digits only, mode, briefing length, shadow flag, status. Written by the service role, readable by the account.
Status stays `planned`: connected / no-answer outcomes are not captured yet.

## Escalation acknowledgement

`escalation_events.ack_expires_at` (24 h) is enforced by `acknowledge_escalation`. `escalation-tick` requires
`CRON_SECRET` (fail-closed).
