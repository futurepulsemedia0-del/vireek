# Call routing runtime — rollout, kill switch, verification

Scope: the published flow in `call_routing_configs.published` now influences calls at three points.

| Stage | Where | What it can change |
|---|---|---|
| `transfer` | `vapi-webhook` `handleTransferDestinationRequest` | Who a call goes to when the AI asks to hand it to a person. |
| `pre_ai` | `vapi-webhook` `handleAssistantRequest` | Forwards an inbound call to a person **before** the AI answers (Vapi `assistant-request` `destination`, 7.5 s limit). Time-based rules only: nothing is known about the caller yet. |
| `pbx` | `pbx-voice`, line destination type `routing` | A PBX line whose open/closed destination is `{"type":"routing"}` follows the flow. Resolves to external number, voicemail or AI. |

Which engine owns a number: a number with a `pbx_lines` row (unique per `phone_number_id`) is handled by `pbx-voice`; a number configured with `vapi_phone_number_id` goes through `vapi-webhook`. Nothing in this repository writes `pbx_lines` yet (no UI/API), so PBX destinations are set by SQL until a management UI exists.
Not touched: `call_flows` (IVR builder, still without a runtime consumer).

## Modes (per tenant, via feature flags)

| `call_routing_runtime` | `call_routing_live` | Mode | Effect |
|---|---|---|---|
| off | any | `off` | No queries, legacy behaviour byte for byte. |
| on | off | `shadow` | Flow is evaluated and the decision logged to `call_routing_decisions`. Callers unaffected. |
| on | on | `live` | The flow may replace the legacy transfer number (`transfer`) and drives `pbx` lines. |
| on | on, plus `call_routing_preai` | `live` + pre-AI | Also forwards calls before the AI answers (`pre_ai`). Without `call_routing_preai` that stage only records decisions. |

Roll out `call_routing_preai` last and separately: it is the only switch that makes callers reach a person instead of the AI.
Precedence in `live` (transfer stage): legacy **emergency** target (on-call schedule / emergency escalation rule) > flow's human destination >
legacy human-request target > `profiles.forwarding_number`. A flow that resolves to AI or voicemail never blocks a transfer.
Any error, timeout (800 ms) or invalid flow means "no override".

A department target dials the first reachable member only: Vapi's transfer destination takes a single number, so
`ringStrategy` only orders the members.

## Rollout

1. Deploy the migration, then the edge functions (`vapi-webhook`), then the web app. Between migration and web app an
   old web bundle cannot publish (the guard raises 42501); drafts keep saving.
2. Enable `call_routing_runtime` for one internal tenant. Place test transfers (normal, emergency, after hours, Spanish caller).
3. Watch agreement for at least 7 days:
   ```sql
   select mode, decision_kind, legacy_source,
          count(*) as n, round(100.0 * avg(agrees::int), 1) as agree_pct,
          count(*) filter (where error_code is not null) as errors,
          percentile_cont(0.95) within group (order by latency_ms) as p95_ms
   from call_routing_decisions
   where account_owner_id = '<tenant uuid>' and created_at > now() - interval '7 days'
   group by 1, 2, 3 order by n desc;
   ```
   Disagreements are expected where the owner built a flow that differs from forwarding; they must be *explainable*.
4. Enable `call_routing_live` for the same tenant. Verify one real transfer end to end, then widen by `rollout_pct`.

## Kill switch

Turn `call_routing_live` off (effect within ~10 s, flag cache TTL). To stop evaluation entirely turn `call_routing_runtime` off.
No deploy needed; no data is lost.

## Design decisions

- **No public API / MCP exposure.** Publishing a flow changes who answers customers' calls, so it is a high-risk action that would need human approval for agents, and there is no existing read surface or consumer demand. It stays dashboard-only, behind `can_manage_numbers`, the RPCs and the audit log. Revisit only with a concrete integration request.
- **`territories`** (Advanced Routing) are read by the dispatch rules engine (`_shared/dispatch/rulesContext.ts`, `booking/capacityEngine.ts`); writes now need `can_manage_service_areas()`.
- After adding the Help Center article run `node scripts/generate-help-sitemap.mjs` (the sitemap test compares against it).

## Rolling back a flow

Dashboard → Call Routing → Version history → Restore. A restore is a new version (`action = 'rollback'`, `rolled_back_from`) and is audited.
It is re-validated against the current team, so a version that references a deleted member cannot be restored.

## Retention and erasure

`call_routing_decisions` stores only the last 4 digits of the destination. It is listed in `OWNED_TABLES`
(`_shared/compliance/ownedTables.ts`), so a `data_retention_policies` row with `dataset = 'call_routing_decisions'`
is swept by `data-retention-sweep` and full-account erasure deletes it. As a fallback without a policy row, call
`select call_routing_purge_decisions(90);` (service role) from your scheduler; it refuses < 7 days. This repository does
not enable `pg_cron` by itself (see the note in `20260928000000_warranty_intelligence.sql`), so scheduling is an operator step.

`call_routing_versions` is append-only for end-user sessions. It is removed by account erasure only (cascade from
`profiles`, or `erase_user_rows()` through the generated `user_id` column that the three routing tables now expose).

## Known limits

- Language comes from `calls.detected_language`; a call without it never matches a language rule. The voice call carries no
  department selection, so department rules never match in the live path today.
- Quiet-hours / consent rules for outbound SMS are unrelated to this path.
- The after-hours fee check (`isAfterHoursAt`) now uses `business_profile.timezone`; tenants without a time zone keep the
  previous UTC behaviour until they set one.
- Not live-verified against Vapi or Twilio. Vapi's own documentation shows `destination.number`, one GitHub doc diff shows `phoneNumber`; the existing code already returns `number` for transfers, so `pre_ai` uses the same field. Confirm with a real test call before enabling `call_routing_preai`.
