---
owner: TBD
kind: runbook
area: voice
last_tested: never
next_test: TBD
---
# Runbook: answer rate drop

Alerts: `answer_rate_critical` (answered / total < 90 % over 10 min, SEV1, per region, status page), `answer_rate_warn` (< 97 % over 30 min, SEV2), `call_completion_low` (completed / answered < 90 % over 30 min, SEV3), and the burn-rate SLO "Calls answered by the AI receptionist" (objective 99.5 %; pages when the error budget burns 14.4x over 60 and 15 min). Synthetic probes (`is_synthetic`) are excluded from all of them.

## 1. Confirm it is real (3 min)
- The alert lists the region and the sample count. A page needs at least 10 calls in the window, so it is not a two-call blip.
- Check the ladder level (`voice_ladder_state`): if automation already stepped down, callers are hearing voicemail or being forwarded; keep that in mind when reading the numbers.

## 2. Find the layer
In `/staff/voice-observability` group by `region`, then by `telephony` and `llm`. In the inspector open two or three unanswered calls and read `ended_reason`.
- Many calls with provider names in `ended_reason`: provider problem, go to `voice-provider-outage.md`.
- Webhook errors alert firing too: go to `voice-webhook-errors.md`.
- One region only: carrier or number problem; check the number's status with the telephony provider.
- Calls that never reached us at all do not appear in `call_traces`; run `voice-reconcile` (see `voice-provider-outage.md`, step 2) to find them.

## 3. Mitigate
Do not wait for automation if callers are dropped: pin the ladder to L2 (voicemail) or L3 (forward to a human) with `voice-resilience-admin`. Details and communication templates are in `voice-provider-outage.md`.

## 4. Verify and recover
Place a test call; expect an answer or the fallback, never silence. After the rate is above 97 % (the recovery threshold is 97 % for critical, 98.5 % for warn, 94 % for completion) for three evaluations the alert resolves and closes its status incident. Unpin only after a live test call. Run `voice-reconcile` and confirm `unrecovered = 0`.

## 5. After
Postmortem within 5 working days (`post-incident-template.md`). Missed calls are listed in each customer's dashboard; tell affected customers per `incident-comms.md`.
