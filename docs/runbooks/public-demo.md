---
owner: platform-security
kind: runbook
area: voice
last_tested: never
next_test: TBD
---

# Public "Talk to Sarah" demo (typed chat + voice)

Scope: `demo-chat`, `demo-voice-gate`, `src/components/demo/*`, kill switch `public_demo`.
Not in scope: the Ask Vireek widget (`site-assistant`), onboarding test calls (they reuse the same Vapi demo assistant id).

## What is enforced where

| Layer | Enforced by | Hard boundary? |
|---|---|---|
| Typed chat | `demo-chat`: kill switch, 6/min + 20/h per client, 4000/day global, 16 KiB body, 400 chars, 30 s deadline | Yes (server) |
| Voice admission | `demo-voice-gate`: kill switch, 2/min + 4/h per client, 300/day global, returns max duration (120 s) | No. Only gates our UI |
| Voice minutes | Vapi dashboard (see below) | Yes, but only if configured there |

The Vapi public key and demo assistant id ship in the web bundle. Anyone can call Vapi directly and skip `demo-voice-gate`.
Therefore the items below must be set in the Vapi dashboard. They could not be verified from the repository.

## Vapi dashboard checklist (manual, UNVERIFIED)

1. Demo assistant: set `maxDurationSeconds` (120 or lower) on the assistant itself, not only as a client override.
2. Demo assistant: no tools attached (`lookup_customer`, `book_appointment`), no transfer, no outbound number.
3. Public key: restrict allowed origins to the production and preview web origins, if the dashboard offers it.
4. Organization: set a spend cap or usage alert that fires well below one day of worst-case demo cost.
5. Demo assistant first message must carry the AI disclosure (same sentence as `business_profile.ai_disclosure_script`).
6. Decide whether demo calls are recorded. If yes, the privacy notice and the on-card text must say so; today the card only says the voice is streamed to the voice provider.

## Emergency stop

Engage kill switch `public_demo` in the kill-switch admin (reason required). Both endpoints answer `503 {"code":"stopped"}` within about 15 s; the UI shows the localized "paused" message. Resume the same way. Customer call handling is not affected.

## Tuning limits

Constants live at the top of `supabase/functions/demo-chat/index.ts` and `supabase/functions/demo-voice-gate/index.ts`. Every change must be mirrored in `docs/security/rate-limit-registry.json` (`inlineLimiters`), otherwise `scripts/security/rate-limit-synthetic.test.mjs` fails.
Worst-case daily voice spend through our UI = `VOICE_GLOBAL_PER_DAY` x `VOICE_MAX_SECONDS` / 60 minutes x Vapi price per minute. Check that number against the spend cap.

## Failure modes

- `daily_cap` shown to visitors: the global counter is exhausted until 00:00 UTC. Raise the constant or wait. A distributed abuser can cause this on purpose; check `demo_voice_rejected` / `demo_chat_rejected` log lines.
- `unavailable` for everyone: `edge_rate_limit_hit` or `kill_switch_snapshot` RPC is failing. The demo fails closed by design.
- Counter rows live in `edge_rate_limits` (salted hash of the client IP, 2-day retention via `purge_edge_security_rows()`). The legacy table `demo_chat_rate_limit` is no longer written; leave it in place.
