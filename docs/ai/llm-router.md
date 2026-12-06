# LLM router (AI Core)

One place decides which provider answers an AI call: `supabase/functions/_shared/ai-core/router.ts` (wiring) and `routerCore.ts` (algorithm, unit-tested).
Provider/model order per task lives in `registry.ts` (`TASK_ROUTES`) and can be overridden by evidence-gated `AI_ROUTE_OVERRIDES_JSON`.

## What it does
| Capability | Default | Switch |
|---|---|---|
| Ordered fallback across the task's chain | on (unchanged) | — |
| Same-provider retry on TIMEOUT / RATE_LIMIT / PROVIDER_ERROR | 1 retry (unchanged) | `AI_ROUTER_MAX_RETRIES` (0–3) |
| Hard timeout per attempt | off (adapter's own timeout) | `AI_ROUTER_ATTEMPT_TIMEOUT_MS` (500–120000) |
| Circuit breaker per provider (in-memory, per isolate) | off | `AI_ROUTER_BREAKER=1` (+ `_THRESHOLD`, `_WINDOW_MS`, `_COOLDOWN_MS`; defaults 5 / 60 s / 30 s) |
| Region constraint (fail closed) | off | `AI_ROUTER_ALLOWED_REGIONS=eu` + `AI_ROUTER_PROVIDER_REGIONS_JSON` |
| Structured logs (`llm_router.attempt/skip/result`, latency, error code, no content) | failures + skips | `AI_ROUTER_LOG=off|events|all` |
| Cost per call | `ai_usage_logs` + cost ledger via `logUsage()` | — |

Nothing set = behaviour identical to before this change.

## Region rules
- Constraint active and a provider has **no declared region** -> excluded (unknown is not compliant).
- A provider is allowed only if **every** region it declares is inside the constraint.
- Env constraint and per-call constraint (`extra.allowedRegions`) must **both** hold.
- If nothing is left: `ALL_PROVIDERS_FAILED` with a note. Data is never sent to an excluded provider.
- Provider regions must come from each vendor's contract/DPA: `TODO(owner)` list the processing regions per provider; `TODO(counsel)` confirm they satisfy the customer-facing residency promise. Code ships with **no** guessed values.

## Migrated call sites (`callLlmJson`, `llmRouter.ts`)
`analyze-job-compliance` (task `job_compliance_review`) and `permit-transaction-agent` (task `permit_packet_draft`).
Default = Gemini only, one attempt, same prompt/temperature/token cap/timeout/schema as before. `LLM_ROUTER_FALLBACK=1` enables the task's full chain.

## Known limits
- Breaker state is per edge isolate (cold start = closed). Shared state is an open decision.
- `RouteEntry.model` is informational today: adapters read their model from env/default. Per-task model pinning needs a `model` field on `NormalizedChatRequest` and a one-line change per adapter.
- Streaming path applies region + breaker but not the per-attempt timeout/retry.
