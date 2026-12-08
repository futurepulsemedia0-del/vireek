# Business phone integrations: forwarding / SIP handoff (task 63)

Status: generic guide + config UI = built. RingCentral / Dialpad / Zoom Phone adapters = **stubs, not live-verified**.

## What exists
- Settings page: `/dashboard/phone-integrations` (owner or `can_edit_business_profile`).
- Table `business_phone_integrations` (one row per account + vendor), written only by edge function `phone-integrations-admin`.
- Adapter port: `supabase/functions/_shared/phone-integrations/types.ts`; registry in `registry.ts`.
- Proof that forwarding works = the test call in Phone Resilience (`/dashboard/voice-resilience`). Saving settings proves nothing.

## What the stubs do (and refuse to do)
- No vendor API call, no assumed payload shape, no assumed signature scheme.
- `verifyWebhookSignature` always returns `false`; `parseCallEvent` always returns `null`.
- `mayIngestCallEvents(adapter)` is `false` until an adapter is `live_verified` AND declares ingestion.

## To take a vendor live (owner must supply)
| Item | Owner input |
|---|---|
| Developer account + app credentials | TODO(owner) |
| Current webhook signature documentation | TODO(owner) |
| 3+ redacted real call-event payloads (answered, missed, voicemail) | TODO(owner) |
| Vireek SIP domain customers should hand off to | TODO(owner) |
| Supported-plan list per vendor (do not assume) | TODO(owner) |
| Customer-facing wording about vendor plan limits | TODO(counsel) |

Then: implement adapter, add webhook edge function (verify signature before parsing, idempotent on provider call id, RLS-scoped insert), live-verify, flip `verification` to `live_verified`, update this file.

## Open decisions
1. Where customers get the Vireek SIP address (env var vs per-account table).
2. Whether `configured` should require a passed test call before showing a "ready" badge.
