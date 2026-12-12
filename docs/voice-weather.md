# Voice weather (`check_weather` and outdoor temperature for emergency rules)

Code: `supabase/functions/_shared/voice-weather/` (`weather.ts`, `outdoorTemp.ts`, `tool.ts`, tests beside them).
Wired from `supabase/functions/vapi-webhook/index.ts` (tool dispatch, `applyEmergencyOverride`, `capture_vertical_intake`).

## Behaviour
- Input is a 5-digit US ZIP (found inside the caller's words). With no place named, the tenant's `business_profile.weather_zip_code` is used. A named non-ZIP place is never answered with the tenant's area.
- Sources: api.zippopotam.us (ZIP to coordinates), api.weather.gov (current-hour forecast, active alerts). Values are an NWS hourly forecast, not a station observation, and the spoken answer says "forecast".
- Budget: 2 attempts per request, 1.8 s per request, 4 s total (1.5 s when feeding the emergency rules). Failure returns a sentence that lets the call continue.
- Cache: 10 minutes per ZIP, at most 200 entries, per isolate.
- Upstream values are normalised: control characters removed, lengths capped, alert severity mapped to a fixed enum, temperatures outside -80..150 °F rejected, the NWS follow-up URL must stay on api.weather.gov.
- Logs: `check_weather` and `outdoor_temp_for_rules` events carry outcome, source, latency and a rounded temperature. They never carry the caller's words or the ZIP.

## Emergency rules
`classifyUrgency({ outdoorTempF })` already treated <= 32 °F (no heat) and >= 95 °F (no cooling) as emergencies, but nothing supplied the value. `outdoorTempForRules` now does, only for temperature-related text, from (1) a `check_weather` reading earlier in the same call (per-isolate memory), (2) the tenant ZIP.

## Environment variables
| Name | Values | Default | Effect |
|---|---|---|---|
| `VOICE_WEATHER_URGENCY` | `off`, `shadow`, `on` | `shadow` | shadow looks up and logs in the background without changing behaviour; `on` passes the temperature to the rules |
| `VOICE_WEATHER_OPEN_METEO` | `on` | unset | allows the Open-Meteo fallback for non-ZIP or non-US places. Leave unset until the licence is confirmed [COUNSEL] |

## Rollout
1. Apply migration `20290404000000_voice_weather_sources.sql`, deploy `vapi-webhook`.
2. Run in `shadow`; check the `outdoor_temp_for_rules` log lines for plausible values and low failure rate.
3. Set `VOICE_WEATHER_URGENCY=on`. Roll back by setting it to `off` or `shadow`.

## Known limits
- US ZIP codes only unless the Open-Meteo fallback is enabled.
- The per-call memory lives in one isolate; when a later tool call lands on another isolate the tenant ZIP reading is used.
- Zippopotam.us and NWS terms are `[VERIFY]` in `data_sources` until a reviewer confirms them.
