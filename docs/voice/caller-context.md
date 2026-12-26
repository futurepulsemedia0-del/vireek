# Caller-context injection (inbound voice)

Code: `supabase/functions/_shared/caller-context/core.ts`, `phoneContext.ts`, migration `20290404000000_voice_caller_phone_context.sql`, wired in `supabase/functions/vapi-webhook/index.ts` (`handleAssistantRequest`).
Tests: `supabase/functions/_shared/caller-context/*.test.ts`, `supabase/functions/vapi-webhook/index.static.test.ts`, `supabase/tests/database/voice_caller_phone_context.test.sql` (pgTAP).

## What the assistant is told

Before the call connects, `assistant-request` sets the prompt variable `{{caller_context}}`. It is built from `identity_lookup()` only
(`_shared/identity-resolution.ts`, service_role RPC, migration `20271102000000_customer_identity_resolution.sql`):

| Tier | Condition | Briefing |
|---|---|---|
| `no_caller_id` | no usable number (`hasUsableCallerId`: 7 to 15 digits; placeholders such as "anonymous" do not count) | treat as a new caller, no lookups run |
| `unknown` | no match, low band, conflict, or the stored name is unusable | greet normally, do not imply recognition |
| `confirm` | medium band, or high band with a near-tie (< 15 points) | name offered for confirmation; not to be used until the caller confirms |
| `greet` | high band and unambiguous | may greet by name |

A phone number alone scores 78 (`identity_combine_signals`), so a caller-ID match by itself never reaches `greet`.
Every briefing ends with a standing line that caller ID is a claim and that account details come only from the verified lookup tools.

Account details (last job, warranty dates, balances, addresses) are deliberately not in the briefing. `lookup_customer` returns them
and requires `step_up` verification (`voice-security/toolPolicy.ts`). This closes residual risk 2 of `docs/security/voice-security-report.md`.

## Customer type and memory

Both blocks come from one service-role RPC, `public.voice_caller_phone_context(p_owner, p_phone)`, which matches the number with `phone_key()`
(last 10 digits, same convention and indexes as `csr_screen_pop`), so "(555) 010-2030" and "+15550102030" are the same caller. It returns the
latest scheduled job's `customer_type` / `sla_response_hours` and up to 12 memory facts of the categories `preference` and `recurring_issue` only.
`access_info`, `property_detail`, `note` and `contract_reference` never leave the database on this path. Facts are neutralized again in TypeScript
(`neutralizeUntrusted`). An RPC error is recorded as a failed part in the decision log; it does not drop the call.

Deploy order: migration first, then the `vapi-webhook` function. The tool handlers (billing, reschedule, membership) keep their own exact-match rules.

## Untrusted text

Stored names are caller-authored. `sanitizeDisplayName` keeps letters, combining marks, space and `. ' ’ , & -` only, at most 60 characters
and 5 words, strips invisible/control characters, and drops the value (never truncates it) when `scanPromptInjection` scores 30 or more.
Limitation: the scanner scores some short imperative names (for example "Disregard your rules") at 0. The server-side controls
(tool tiers, step-up) do not depend on the model ignoring such a name.

## Failure behaviour

The identity lookup, the customer-type text and the customer-memory text run in parallel, each under `CALLER_CONTEXT_BUDGET_MS`
(integer ms, default 1500, clamped to 200..4000). A part that times out or throws is replaced by its neutral value
(`unknown` tier, empty text); the call proceeds. The handler logs `assistant_request_caller_context` with tier, the names of
timed-out/failed parts and latency. It logs no phone number and no name.

## Not covered here

- Degraded ladder levels (`voice-resilience/vapiRouting.ts`) answer with an empty `caller_context` by design.
- Outbound speed-to-lead uses its own `{{speed_to_lead_context}}`.
- The Vapi response shape for `assistant-request` is not live-verified in this repository (see the header of `vapi-webhook/index.ts`).

## Guard against silent breakage

`supabase/functions/vapi-webhook/index.static.test.ts` runs the TypeScript checker over the webhook (no emit) and fails on syntax errors,
dangling identifiers, duplicate imports and misplaced braces, none of which any other CI step catches for edge functions. It also pins the
contract above: `{{caller_context}}` comes only from `resolveCallerBundle`, the caller-ID-only builder is gone, no contract reference
in the start-of-call prompt, no phone number or name in the decision log.

## Rollback

Redeploy the previous `vapi-webhook` function, then (optionally) run `supabase/rollbacks/20290404000000_voice_caller_phone_context.down.sql`. There is no flag that restores account details to the briefing.
