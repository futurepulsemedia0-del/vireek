# Human transfer (`request_human_transfer`)

Status of facts: **code behaviour** is read from this repository; **Vapi-side configuration** is not in the repo and must be checked in the Vapi dashboard (marked TODO(owner)).

## Flow
1. Caller asks for a person → model calls tool `request_human_transfer` with `{ reason?: string }` (`reason` capped at 300 characters by `toolPolicy.ts` and again by `sanitizeTransferReason`).
2. `vapi-webhook` (`toolRequestHumanTransfer`) upserts `calls` with `human_transfer_requested = true`, `human_transfer_reason`. It never writes NULL over `caller_phone`/`caller_name` and does not touch `summary`.
3. DB triggers: `trg_calls_stamp_human_transfer` sets `human_transfer_requested_at` (server time, first value wins); `trg_notify_human_transfer_request` inserts one `human_transfer_request` notification on the false→true flip.
4. The tool reply tells the model what to say: live transfer / main forwarding number / **no transfer available** (then it must not promise one and takes a callback number instead).
5. Vapi asks `transfer-destination-request`. `handleTransferDestinationRequest` picks the first VALID E.164 number, in order: emergency/on-call target, `human_request` rule target, profile forwarding number. A number equal to the caller's own number is skipped (it would loop the call back to the assistant). The chosen kind is stored in `calls.transfer_destination_kind` (`emergency | human_rule | forwarding_number | unavailable`).

## Settings
`business_profile.escalation_rules`: only `action = transfer` is used by the voice backend. The editor now normalizes phone targets to E.164 and blocks saving an invalid one; `sms`/`email` rules on `human_request` show a notice that they have no effect.

## Vapi configuration (TODO(owner))
- The assistant must expose a function tool named exactly `request_human_transfer` with one optional string parameter `reason`, pointing at the `vapi-webhook` URL. The tool schema is not stored in this repo.
- A transfer-call tool with a dynamic destination (server `transfer-destination-request`) must be enabled on the assistant.
- Not verified here: what Vapi reports in `endedReason` when the transferred party does not answer. Transfer outcome (connected / no answer) is therefore NOT recorded; only the resolved destination kind is.

## Known limits
- No business-hours or on-call logic for non-emergency human requests (rule target, then forwarding number).
- Notification text is English (same as the existing `emergency_call` trigger).
- TODO(counsel): recording and two-party-consent behaviour on the human leg after a caller declined recording.

## Verify
`npx vitest run supabase/functions/_shared/voice-hardening/humanTransfer.test.ts src/lib/escalationRules.test.ts src/i18n/humanTransferKeys.test.ts`
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/human_transfer.sql`
