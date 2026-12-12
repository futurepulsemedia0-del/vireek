# Runbook: Call Sarah now

Flow: `/onboarding/first-call` → edge function `first-call-start` → Vapi → `first_call_sessions`.
Progress comes from DB triggers fed by `vapi-webhook`; the `refresh` action asks Vapi directly if the webhook is late.

| Symptom | Check |
|---|---|
| Every ring says unavailable | `VAPI_PRIVATE_KEY` set; `FIRST_CALL_KILL_SWITCH` not `1` |
| Always "being set up" | `business_profile.vapi_assistant_id` and `vapi_phone_number_id` for the owner |
| No live transcript | `vapi-webhook` deployed and set as the assistant's server URL |
| "Text me" never arrives | cron job `vireek-first-call-sweep`; Twilio env vars; `app.settings.*` values |
| Rate limited | 3/hour, 8/day per account; 6/day per destination number |

Kill switch: set `FIRST_CALL_KILL_SWITCH=1` (phone off, browser call keeps working). Remove it to restore.
Logs: search `first_call_failed` and `first_call_provider_rejected`. They contain no phone numbers.
Privacy: the full number is stored only with opt-in, and erased after sending, cancel, or 30 days. The number hash is erased after 2 days.
