---
owner: TBD
kind: runbook
area: voice
last_tested: never
next_test: TBD
---
# Runbook: voice tool-call failures and booking success

Alerts: `tool_failure_high` (failed tool calls / all tool calls > 10 % over 15 min, at least 30 calls, SEV3), `booking_success_low` (booked / attempted < 70 % over 60 min, at least 15 attempts, SEV3), and the burn-rate SLO "Booking attempts that succeed" (objective 90 %).

## 1. Which tool
Live tool events are kept 14 days in `call_trace_events`. As an operator run:

```sql
select name, count(*) as total, count(*) filter (where ok is false) as failed,
       round(avg(duration_ms)) as avg_ms
  from public.call_trace_events
 where kind = 'tool' and occurred_at > now() - interval '1 hour'
 group by name
 order by failed desc;
```
Repeat with `kind = 'crm'` to look at CRM writes. Event `attrs` is capped at 2 KB and never holds names, numbers or transcript text.

## 2. Interpret
| Pattern | Meaning | Next |
|---|---|---|
| One tool fails for every tenant | our code or an upstream API | check the latest deploy of the function behind that tool; roll back if it lines up |
| One tenant only | that tenant's integration (expired CRM or calendar connection) | see the integration status in their dashboard; ask them to reconnect |
| `retried` high, `failed` low | slow upstream | treat as latency, see `voice-latency-high.md` |
| Booking low, tools healthy | callers abandoning or unavailable slots | sample calls in the inspector before changing anything |

## 3. Mitigate
Failed bookings are still captured as leads or voicemail; confirm that before telling tenants anything. If the CRM sync is down for everyone, post a manual update on the status page for component `crm-sync`: SEV3 alerts do not open status incidents by themselves (only SEV1 and SEV2 rules do).

## 4. Verify
Place a test call that books a slot; check the appointment exists and a `tool` event with `ok = true` was written. The alert resolves after three healthy evaluations (tool failures back under 5 %, booking success back above 80 %).

## 5. After
List tenants whose bookings failed in the window and send the correction per `incident-comms.md`.
