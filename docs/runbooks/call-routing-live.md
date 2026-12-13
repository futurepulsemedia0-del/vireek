# Live call routing (language / request routing at transfer time)

Status labels: **TESTED** (executed), **STATIC** (parsed only), **NOT LIVE-VERIFIED** (needs Vapi/Twilio or a database).

## What it does
When the voice agent asks for a transfer, `vapi-webhook` (`handleTransferDestinationRequest`) can pick the destination from the account's **published** flow in `call_routing_configs` instead of the single forwarding number. Rules run top to bottom; the first enabled match wins (emergency, holiday, hours, language, department). Language names, native names and codes share one key (`languageKey`: "Spanish", "español", "es-MX" → `es`). The department comes from the agent's `department` argument and only selects a department that exists in the flow.

Code: `supabase/functions/_shared/call-routing/` (`engine.ts` pure, `live.ts` orchestration, `ports.ts` Supabase adapter, `hints.ts`). Simulator parity: `src/lib/callRoutingParity.test.ts`. Migration: `20290403120000_call_routing_live_engine.sql`.

## Modes (`call_routing_configs.live_mode`)
| Mode | Effect |
|---|---|
| `off` (default) | Legacy chain only: emergency target → human-request target → forwarding number. |
| `shadow` | Engine decides and writes one row to `call_routing_decisions`; the legacy destination is still dialed. |
| `enforce` | The engine's number is dialed. `config_no_transfer` is returned only for non-urgent calls. |

A mode cannot be `shadow`/`enforce` without a published flow (`call_routing_live_requires_published`).

## Safety rules (enforced in `resolveWithLegacy`, TESTED)
1. Any error, timeout (1.5 s) or invalid published document → legacy destination.
2. Emergency call with an on-call/emergency escalation target → that target wins.
3. Emergency call without one → the config is followed only through a matched, enabled **emergency** rule; otherwise legacy.
4. An emergency or an explicit human request is never answered with "no transfer"; the legacy number is used.
5. Targets must be valid E.164; the engine never guesses a country code.

## Rollout
1. Deploy the migration, then `vapi-webhook` and `escalate-emergency`.
2. In the Vapi dashboard add two optional string parameters to the `request_human_transfer` tool: `caller_language`, `department` (NOT LIVE-VERIFIED; without them the language falls back to the call row and the customer's stored language, and department rules never match).
3. Pilot account: set `live_mode = 'shadow'` (Call Routing → Live routing → Test only). Run for a few days.
4. Review `call_routing_decisions` (`differs_from_legacy`, `reason`, `chosen_kind`). Resolve every "human requested without a person" warning.
5. Set `enforce`.

## Rollback
`update call_routing_configs set live_mode = 'off' where account_owner_id = '<id>';` Effect is immediate (read per transfer). No deploy.
Fleet-wide: `update call_routing_configs set live_mode = 'off' where live_mode <> 'off';`

## Monitoring
Edge logs: `transfer_resolved` (fields `routing_mode`, `used_routing_flow`), `transfer_routing_fallback_legacy` (field `error`: `routing_load_timeout`, `routing_hints_timeout`, `published_config_invalid`, `routing_config_read_failed`), `transfer_routing_no_transfer`. A rising `transfer_routing_fallback_legacy` count means the account silently runs on the legacy path.

## Known limits
- The transfer response carries one number. Ordered overflow ("try Ana, then Bob") and simultaneous ringing are recorded in the decision chain but not executed. NOT LIVE-VERIFIED whether the transfer-destination response may carry a plan.
- Routing before the AI answers (holiday/after-hours straight to voicemail) is not covered; it needs a verified `assistant-request` response shape.
- `call_flows` (IVR builder) and `pbx-voice` are separate systems and are not changed here.
- `isAfterHoursAt` in `vapi-webhook` uses UTC, not the business time zone. The routing engine uses the flow's time zone.
