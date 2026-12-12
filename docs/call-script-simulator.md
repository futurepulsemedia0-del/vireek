# Call Scripts — test-call simulator

Owner-facing preview on `/dashboard/call-scripts` → **Test** tab. The owner types as the caller; the function returns what the AI receptionist would say if the draft (or saved version) were live. Nothing is booked, sent, recorded or stored.

## Pieces

| Layer | Path |
|---|---|
| Pure logic (request contract, lock pre-check, prompt, reply normalisation, reply review) | `supabase/functions/_shared/call-scripts/simulator.ts` |
| Edge function | `supabase/functions/call-script-simulate/index.ts` |
| Client call | `simulateTurn()` in `src/lib/callScripts.ts` |
| UI | `src/components/call-scripts/TestCallSimulatorPanel.tsx` |
| Strings | `src/locales/en/callSimulator.json` via `src/i18n/callSimulatorNamespace.ts` |
| Tests | `src/lib/callScriptSimulator.test.ts`, `src/components/call-scripts/TestCallSimulatorPanel.test.tsx` |

## Fidelity

The script block in the simulated prompt is the output of `buildCallScriptsContext()`, the same function the live path (`runtime.ts` → `vapi-webhook`) uses. Known differences from a live call: only the draft for the scenario under test is injected (live injects every published scenario), voice pace guidance and the provider voice model are not applied, and the live base assistant prompt (AI disclosure, recording consent, business hours) is configured outside this function.

## Guards

1. JWT + `can_edit_call_scripts()`.
2. Per account owner: `SIM_LIMITS.perMinute` (20) and `SIM_LIMITS.perDay` (300) through `edge_rate_limit_hit()`. If the limiter fails, the request is refused (503); no model call is made.
3. Body ≤ 40 KB, strict schema, unknown fields rejected, at most 24 turns, last turn from the caller.
4. Script text that `call_script_versions_lock_check()` would refuse to save is refused with `locked_language` (422) and the same rule ids from `voice-autopilot/locks.ts`.
5. `askVireekAi` runs with `accountId` = owner (tenant AI budget + cost ledger), `source: "call-script-simulate"`, and `skipKnowledgeBrief: true` (no Vireek product knowledge in a receptionist prompt).
6. Model output is normalised (markdown removed, ≤ 900 chars).
7. Logs carry ids, scenario, latency, provider and flags only — never conversation text.

## Reply review flags

`price_not_in_script`, `multiple_questions`, `too_long`, `safety_guidance_missing`, `claims_human`, `mentions_script`, `unconfirmed_arrival`. Each rule comes from guidance the live assistant already has. Patterns are English only; a reply in another language is not checked, and the UI says so.

## Error codes (response `code`)

`unauthenticated` 401 · `forbidden` 403 · `payload_too_large` 413 · `invalid_json` / `unknown_field` / `invalid_script` / `invalid_turns` / `last_turn_not_caller` 400 · `locked_language` 422 · `rate_limited` 429 (`Retry-After`) · `budget_exceeded` 429 · `guardrail_blocked` 422 · `ai_timeout` 504 · `ai_unavailable` / `empty_reply` 502 · `limiter_unavailable` 503.

## Localisation

`callSimulator` is an S4 namespace (`src/i18n/locales.config.ts`): English is required, other languages fall back to English. Flag and safety strings fall under `HUMAN_REVIEW_REQUIRED_KEYS`, so they may not ship machine-only. TODO(owner): decide which languages get reviewed translations.
