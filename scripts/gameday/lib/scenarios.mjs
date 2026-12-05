// scripts/gameday/lib/scenarios.mjs
//
// Game-day scenario catalog. Every scenario points at rows of docs/runbooks/voice-fmea.md (scenarios.test.mjs checks
// that those rows exist) and uses ONLY injection hooks that already exist:
//   chaos   -> voice-resilience-admin `set_chaos` (needs VOICE_CHAOS_ENABLED=true on the staging functions)
//   webhook -> plain HTTP requests to staging vapi-webhook (no vendor is called, nothing is stored)
//   db      -> N psql sessions running pg_sleep() against the STAGING database to occupy connections
//   manual  -> cannot be automated safely; listed so the results sheet is complete

/** Faults that voice-health-tick really maps to synthetic provider outcomes (CHAOS_TARGET). */
export const WIRED_CHAOS_FAULTS = Object.freeze(['engine_down', 'engine_slow', 'carrier_down', 'sms_down', 'tools_down']);
/** Accepted by voice-resilience-admin (FAULTS) but NOT mapped in voice-health-tick: setting them does nothing today. */
export const UNWIRED_CHAOS_FAULTS = Object.freeze(['db_slow', 'tts_fail', 'keys_expired']);

export const SCENARIOS = Object.freeze([
  { id: 'engine_down', kind: 'chaos', fmea: [3, 5], fault: 'engine_down', expectLevel: 2, title: 'Voice engine down (provider outage / 5xx)' },
  { id: 'engine_slow', kind: 'chaos', fmea: [4, 6], fault: 'engine_slow', expectLevel: 1, title: 'Voice engine slow (provider timeouts, p95 above threshold)' },
  { id: 'tools_down', kind: 'chaos', fmea: [10], fault: 'tools_down', expectLevel: 1, title: 'Tool calls failing (booking / CRM / calendar)' },
  { id: 'carrier_down', kind: 'chaos', fmea: [1], fault: 'carrier_down', expectLevel: 0, title: 'Carrier API failing alone: breaker opens, ladder stays at L0' },
  { id: 'sms_down', kind: 'chaos', fmea: [18], fault: 'sms_down', expectLevel: null, title: 'SMS provider down (observe only: expected level is unverified)' },
  { id: 'webhook_bad_secret', kind: 'webhook', fmea: [9], case: 'bad_secret', title: 'Webhook with a wrong secret is rejected by the app (401)' },
  { id: 'webhook_wrong_method', kind: 'webhook', fmea: [9], case: 'wrong_method', title: 'Webhook GET is rejected (405)' },
  { id: 'webhook_invalid_json', kind: 'webhook', fmea: [13, 14], case: 'invalid_json', title: 'Webhook with an invalid body never answers 5xx' },
  { id: 'db_latency', kind: 'db', fmea: [12], sessions: 5, sleepSeconds: 60, title: 'Database latency / connection pressure (pg_sleep sessions)' },
  { id: 'webhook_outage_reconcile', kind: 'manual', fmea: [14, 15], title: 'Stop the staging webhook ~10 min, then run voice-reconcile (manual, see gameday.md)' },
  { id: 'provider_keys_expired', kind: 'manual', fmea: [9], title: 'Rotate/revoke the STAGING engine key and watch breaker + ladder (manual; fault keys_expired is not wired)' },
]);

export const byId = (id) => SCENARIOS.find((s) => s.id === id) ?? null;
