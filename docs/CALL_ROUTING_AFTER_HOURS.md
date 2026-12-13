# Call routing: after-hours rules and live mode

Code: `src/lib/callRouting.ts` (editor model + simulator), `src/lib/callRoutingWindow.ts` (time windows), `src/pages/CallRoutingPage.tsx`, `src/components/call-routing/*` · live engine: `supabase/functions/_shared/call-routing/{engine,hours,live}.ts`, wired in `supabase/functions/vapi-webhook/index.ts` (`handleTransferDestinationRequest`) · data: `call_routing_configs` (`supabase/migrations/20270501000000_call_routing.sql`, `20290404000000_call_routing_after_hours.sql`).

## What a published flow does
Publishing only saves a version. Calls use it only when the account's **live mode** is switched on:

| `live_mode` | Effect |
|---|---|
| `off` (default) | Nothing. Behaviour is exactly as before the feature. |
| `shadow` | On every `transfer-destination-request` the engine decides and logs `call_routing_decision` (`would_change` says whether the live number would differ). The call is not changed. |
| `live` | The decision may choose the transfer number. |

Number precedence in `live`: existing emergency target (on-call / escalation rule) → flow decision → `human_request` escalation target → `forwardingNumber`. The flow never overrides the existing emergency path.

## Rules
First enabled rule that matches wins. Evaluable live: `emergency`, `holiday`, `hours`. `language` and `department` rules cannot be evaluated at transfer time and are logged as `not_evaluable`.

`hours` rules take an optional **window** `{ days[], from, to }`: the rule applies only when the business state matches (usually "closed") and the time is inside the window. Days name the day a window starts on; `to` earlier than `from` runs past midnight. Example order: weeknights 18:00–22:00 → on-call tech; every night 22:00–06:00 → AI; any other closed time → answering service.

A malformed window never matches (fail closed); the call falls through to later rules and the flow fallback.

## Time zone
Business hours, holidays and windows are evaluated in `business_profile.timezone` when set (live), otherwise in the flow's own `timezone`. The editor warns when the two differ. Overnight shifts keep the early morning of the next day open (Mon 18:00–02:00 covers Tue 01:00).

The fee-disclosure and on-call code in `vapi-webhook` use the same business time zone; with no time zone set they keep the previous UTC behaviour.

## Limits (not implemented)
Live transfers pick the **first reachable number** of rule target → overflow → fallback. Ring time, ringing a whole department at once, and language/department rules are not applied. The Vapi `assistant-request` direct-forward response is not used (contract not verified in this repo).

## Safety properties
- Fail-open: any error, bad config or 1.2 s timeout → mode `off` for that call, `call_routing_failed_open` logged.
- Kill switch: set secret `CALL_ROUTING_LIVE_DISABLED=1` on the `vapi-webhook` function to force `off` for every account.
- Server-side validation: `call_routing_validate_config` runs on every change of `published` (30 rules, E.164, ring 5–60 s, window shape). `live_mode <> 'off'` requires a published flow. `published_version` cannot decrease.
- Audit: `published_call_routing` and `changed_call_routing_live_mode` rows in `audit_log`.
- Logs contain ids and kinds only, never phone numbers or holiday labels.

## Rollout runbook
1. Apply migration `20290404000000_call_routing_after_hours.sql`; confirm `business_profile.timezone` exists.
2. Deploy `vapi-webhook`.
3. Publish a flow on a test account, set Live routing to **Shadow** (UI) or `update call_routing_configs set live_mode='shadow' where account_owner_id='<uuid>'`.
4. Place test calls that trigger a transfer; read `call_routing_decision` logs. Check `would_change` and the `trace`.
5. Switch to **Live** for that account; repeat. Roll out account by account.
6. Rollback: set the account to `off`, or set `CALL_ROUTING_LIVE_DISABLED=1`. Schema rollback: `supabase/rollback/20290404000000_call_routing_after_hours.rollback.sql`.

## Tests
`npx vitest run src/lib/callRouting src/i18n/callRoutingLiveKeys.test.ts src/components/call-routing supabase/functions/_shared/call-routing supabase/functions/vapi-webhook/callRoutingWiring.test.ts` · `supabase test db` (`supabase/tests/database/call_routing_after_hours.test.sql`) · `node scripts/check-ts-syntax.cjs`.
`src/lib/callRoutingParity.test.ts` fails if the editor simulator and the live engine ever disagree.
