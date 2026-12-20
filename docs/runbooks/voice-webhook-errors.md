---
owner: TBD
kind: runbook
area: voice
last_tested: never
next_test: TBD
---
# Runbook: Vapi webhook error rate

Alert: `webhook_5xx_high` (incoming webhook rows with `status = 'error'` / all incoming rows > 2 % over 10 min, at least 50 rows, SEV2, status component `api`). Source table: `public.webhook_logs` with `direction = 'incoming'`.

## 1. Look at the numbers
```sql
select status, count(*) from public.webhook_logs
 where direction = 'incoming' and created_at > now() - interval '30 minutes'
 group by status order by 2 desc;
```
Then read the `vapi-webhook` function logs for the same minutes. Every line carries `traceId` and `requestId`; the same `traceId` follows a call across requests.

## 2. Likely causes
- Signature or secret header rejected after a rotation: see `vapi-webhook-secret-header.md` and `secret-rotation.md`.
- A bad deploy of `vapi-webhook`: compare the first error time with the deploy time; roll back first.
- Database or function platform trouble: check the Supabase dashboard; see `database-outage.md` if the database is the cause.
- Provider sending a changed payload: sample a failing request from the logs and compare with the parser.

## 3. Protect the data
Missed events are recoverable: run `voice-reconcile` for the window, then replay `dead` rows in `voice_webhook_events` (see `voice-provider-outage.md`, step 5). Confirm `unrecovered = 0` before closing.

## 4. Verify
After the fix place a test call and confirm a `call_traces` row appears within a minute of the end-of-call report. The alert resolves after three evaluations under 0.5 % errors and closes its status incident.

## 5. After
Postmortem within 5 working days. If calls were lost, notify affected tenants per `incident-comms.md`.
