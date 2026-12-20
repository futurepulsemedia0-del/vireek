---
owner: TBD
kind: runbook
area: voice
last_tested: never
next_test: TBD
---
# Runbook: voice latency high

Alerts: `turn_latency_p95_critical` (p95 turn latency > 4000 ms over 15 min, SEV2, per region, shows on the status page), `turn_latency_p95_warn` (> 2500 ms over 30 min, SEV3), `ttfw_p95_high` (time to first word p95 > 3000 ms over 30 min, SEV3). Definitions live in `supabase/functions/_shared/observability/alertRules.ts`; the numbers come from `public.obs_voice_metrics`.

## 1. Scope (5 min)
Read the alert text: the scope is the region. Then split the same numbers by provider in the staff page `/staff/voice-observability` (group by `region`, `asr`, `llm`, `tts`, `telephony`; backed by `obs_voice_dashboard`).

| Symptom | Likely layer | Column in `call_traces` |
|---|---|---|
| Only one LLM provider slow | LLM | `llm_ttfb_p95_ms`, `llm_provider` |
| Only one TTS provider slow | speech synthesis | `tts_ttfb_p95_ms`, `tts_provider` |
| ASR slow or low confidence | speech recognition | `asr_p95_ms`, `asr_conf_avg` |
| One region or dial code only | telephony / network | `jitter_ms`, `packet_loss_pct`, `mos`, `telephony_provider` |
| Everything slow at once | our edge functions or database | check Supabase function and database dashboards |

## 2. Act
- One provider slow: confirm on its status page, then follow `voice-provider-outage.md` (ladder pin, provider switch). For an LLM change see `model-change.md`.
- Our side slow: check recent deploys of `vapi-webhook` and the tools it calls; roll back the last deploy first, investigate afterwards.
- Single-call questions: open the call in the Call Inspector (numeric trace, no transcript needed).

## 3. Verify
Place a test call; turn latency in the inspector should be back near the usual level. The alert resolves itself after three healthy evaluations (recovery threshold is stricter than the trigger: 3000 ms / 2000 ms / 2200 ms).

## 4. After
If the status page was opened it is closed by the alert. Record cause and minutes-to-detect next to the gameday numbers (`gameday.md`). Do not quote a latency or uptime figure to customers that was not measured.
