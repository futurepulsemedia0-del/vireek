# Priority Call Queue

Route: `/dashboard/call-queue`. Ranks who to call next from missed-revenue signals and lets a team member text them in one click.

## Sources and scoring
Pure ranking in `src/lib/callQueue.ts`; data loading in `src/lib/callQueueData.ts`. Sources: revenue recovery ledger, quotes, invoices, memberships, calls, customers. Outcomes are stored in `call_queue_outcomes` through the RPC `log_call_queue_outcome` and are read by the rescue loop (`src/lib/rescueLoop.ts`).

## One-click text (`supabase/functions/call-queue-sms`)
Logic: `supabase/functions/_shared/callQueue/smsSend.ts`. Every text goes through `sendCompliantSms` (A2P, opt-out, DNC, quiet hours, fraud gate).

| Rule | Behaviour |
|---|---|
| Destination | Must belong to a contact of the same account (`call_queue_phone_is_known`, matched on the last 10 digits). Otherwise 403 `UNKNOWN_CONTACT`. |
| Idempotency | The client sends `idempotencyKey`. The same key never produces a second text; a repeat returns the stored result (`duplicate: true`). Keys live in `call_queue_sms_sends`. |
| Same item twice | Another key for the same queue item within 10 minutes returns 409 `RECENTLY_TEXTED`. |
| Quiet hours | The text is queued. The response has `deferred: true` and `sendAt`; the UI says "scheduled", never "sent". |
| Unknown outcome | If the provider call throws, the row stays `sending`. The key is blocked rather than risking a duplicate text. Check the Inbox. |
| Audit | `audit_log` actions `call_queue_sms_sent`, `call_queue_sms_deferred`, `call_queue_sms_failed`. Metadata holds the item key only: no phone number, no message body. |
| Inbox | A conversation created by this text starts as read. An existing conversation keeps its unread flag. |

## Data
`call_queue_sms_sends` stores no phone number and no message body. RLS: select for the account (`get_account_owner_id()`); writes only through the edge function (service role). Registered in the ownership register as `telemetry_operational` and excluded from the tenant export as an operational idempotency ledger.

## Compatibility
`itemKey` and `idempotencyKey` are optional. A client without them still works but has no replay protection.

## Rollback
Redeploy the previous `call-queue-sms`. The new table and function are additive and harmless if unused.
