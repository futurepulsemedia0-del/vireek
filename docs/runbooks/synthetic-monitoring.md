# Synthetic monitoring and SLOs (voice pipeline)

## How it works
`synthetic-probe` (cron, every minute) makes a Vapi **probe caller assistant** dial a **target number** whose production assistant belongs to a **synthetic tenant**. A minute later it verifies, from the product's own rows (`calls`, `jobs`) and the webhook sink, five SLIs: availability, answer latency, speech-recognition accuracy, booking success, webhook delivery. `slo-evaluate` (every 5 min) burns error budgets, opens/resolves incidents and notifies status subscribers. `status-feed` publishes them.

Region = the market the target number serves. Create one target (and ideally one synthetic tenant) per region, with a probe caller number from that region.

## One-time setup
1. Run the migration `20271102000000_synthetic_monitoring_slo.sql` (idempotent).
2. Create one **synthetic tenant** per region (a normal account with its own Vapi assistant + phone number, price book and open schedule), then run (replace the id):
   `update profiles set is_synthetic_tenant = true where id = '<tenant-user-id>';`
3. In Vapi create the **probe caller assistant** (any voice). System prompt: `{{probe_script}}`. First message mode: wait for the callee to speak. Add a Vapi phone number for it per region.
4. In each synthetic tenant: Integrations -> Webhook URL =
   `https://<project-ref>.supabase.co/functions/v1/synthetic-webhook-sink?t=<sink_token>` (the token is created with the target, see step 5; read it once with `select sink_token from synthetic_probe_targets where label = '...'` in the SQL editor).
5. Register a target (replace every value):
```sql
insert into synthetic_probe_targets
  (region, label, target_number, tenant_user_id, probe_caller_number, probe_phone_number_id, probe_assistant_id, interval_minutes)
values
  ('us-east', 'Main line', '+15551230001', '<synthetic-tenant-user-id>', '+15551230002', '<vapi-probe-phone-number-id>', '<vapi-probe-assistant-id>', 15);
```
6. Deploy: `supabase functions deploy synthetic-probe slo-evaluate synthetic-webhook-sink status-feed --no-verify-jwt`
7. Secrets already used elsewhere: `VAPI_PRIVATE_KEY`, `PUSH_DISPATCH_SECRET`, `STATUS_NOTIFY_WEBHOOK_SECRET`, `SITE_URL`. Optional: `supabase secrets set SLO_ALERT_WEBHOOK_URL=<slack incoming webhook>`.
8. No pg_cron? Schedule `select public.synthetic_cron_tick('synthetic-probe','{"action":"dispatch"}')` and `...'{"action":"verify"}'` every minute, `select public.synthetic_cron_tick('slo-evaluate','{}')` every 5 minutes, `select public.synthetic_purge_artifacts(3,100)` daily.

## Reading results
`/staff/reliability` shows budgets, burn rates, per-region latency, targets and runs. A run with status `error` is a probe-side fault and never counts against an SLO.

## Tuning
Thresholds: `SLI_THRESHOLDS` in `_shared/synthetic/metrics.ts`. Objectives: `update slo_definitions set objective = 0.999 where key = 'voice_availability';`. Burn-rate rules: `DEFAULT_RULES` in `_shared/synthetic/slo.ts`.
## Operating targets (staff, audited)
Run as a Vireek staff user or with the service role. Each real change writes a row to the probe tenant's audit trail (`synthetic_target.activated`, `.deactivated`, `.interval_changed`); a call that changes nothing writes nothing.
- Pause or resume: `select public.staff_synthetic_target_set_active('<target uuid>', false);` (resume sets `next_run_at = now()`).
- Change cadence (5 to 1440 minutes): `select public.staff_synthetic_target_set_interval('<target uuid>', 30);`
- Rotating `sink_token` has no RPC on purpose: the sink URL is registered on the probe tenant's webhook endpoint, and rotating without updating it silently breaks the webhook-delivery SLI.
## Probe dead-man switch
Migration `20290411000000_synthetic_probe_heartbeats.sql` registers four monitor-only rows in `job_heartbeats`: `synthetic-probe-dispatch`, `synthetic-probe-verify`, `slo-evaluate`, `synthetic-probe-health`. The edge functions beat them; `job_heartbeat_evaluate()` opens SEV2 alerts (Slack / PagerDuty, never the public status page).
- Dispatch or verify silent for about 4 minutes, or `slo-evaluate` silent for about 15 minutes: cron is not scheduled, `app.settings.edge_function_base_url` / `push_dispatch_secret` is missing (`synthetic_cron_tick` returns silently), or the function returns 401/500 (check `VAPI_PRIVATE_KEY`, `PUSH_DISPATCH_SECRET`).
- `synthetic-probe-health` fails 3 evaluations in a row (about 15 minutes after a target is overdue): `select * from synthetic_probe_health();` shows each active target as `stale` (no run started) or `probe_errors` (runs started, none reached a product verdict). Overdue means no passed/failed run for max(3 x interval_minutes, 20 minutes).
- Pause on purpose: `supabase secrets set SYNTHETIC_PROBE_ENABLED=false` stops new probe calls (verify still closes open runs) and silences the health alert. Remove the secret or set it to `true` to resume.
- Environment without probes (staging, local): `update job_heartbeats set enabled = false where job_name in ('synthetic-probe-dispatch','synthetic-probe-verify','slo-evaluate','synthetic-probe-health');`
## Load and soak (k6)
`load/k6/api-v1.load.js` and `load/k6/webhook.soak.js`, staging only (production hosts are refused). Run from GitHub Actions: **k6 load and soak**, or locally, see the header of each file.
