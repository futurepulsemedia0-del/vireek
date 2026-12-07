# AI model governance

> **DRAFT — not adopted.** Policy owner: TODO(owner) · Approved: TODO(owner) (date). Internal engineering and product document; **not legal advice** and **no claim** of certification or regulatory compliance. **TODO(owner)** = a fact only the business can supply. **TODO(counsel)** = a legal or contractual judgement.
>
> This file adds the *model lifecycle* on top of [`../ai-governance/ai-policy.md`](../ai-governance/ai-policy.md) (acceptable use, human oversight, incidents). It does not repeat that policy; where the two differ, the policy wins until the owner reconciles them.

Related: [`model-cards/README.md`](./model-cards/README.md) (one card per vendor) · [`model-card-template.md`](./model-card-template.md) · [`../compliance/dpia-voice-ai.md`](../compliance/dpia-voice-ai.md) · [`../compliance/data-map.md`](../compliance/data-map.md) · [`../vendor-exit/README.md`](../vendor-exit/README.md) · [`../compliance/policies/ai-incident-response.md`](../compliance/policies/ai-incident-response.md) · [`../compliance/state-ai-laws.md`](../compliance/state-ai-laws.md)

## 1. Scope

A **model** here is any LLM, embedding, speech-to-text (STT), text-to-speech (TTS) or voice-agent platform that receives Vireek or customer data, plus the browser speech API. Every one needs a card in `docs/ai/model-cards/`. Fixtures and unit tests with mocked models are out of scope.

## 2. Sources of truth (what is measured, what is not)

| Question | Source | Command |
|---|---|---|
| Which AI call sites exist? | `scripts/ai-governance/inventory.mjs` | `npm run ai-governance:inventory` / `:check` |
| What does each vendor card say about code? | `scripts/ai-governance/gen-model-cards.mjs` | `npm run ai-governance:model-cards` / `:model-cards:check` |
| Task → provider order | `supabase/functions/_shared/ai-core/registry.ts` | — |
| Vendor exit plan | `docs/vendor-exit/<vendor>.md` | `node scripts/compliance/gen-vendor-exit.mjs --check` |

**Not visible from code** (must be filled by hand, never guessed): STT / LLM / TTS chosen *inside* Vapi, live `AI_ROUTE_OVERRIDES_JSON`, region settings at any vendor, retention and training terms, contract status, eval *results*.

## 3. Lifecycle

| Stage | Required before moving on | Who |
|---|---|---|
| Propose | Purpose, data classes sent, tenant-isolation approach (`accountOwnerId` / RLS), kill-switch plan | Proposer |
| Card | New vendor: add to `CARD_VENDORS` and `PROVIDERS` (inventory), run the generator, fill sections 5–7 of the card | Row owner |
| Risk class | Set per card (never by the generator) | TODO(counsel) |
| Approve | Owner signs card; DPIA / data-map updated if a new data class or region appears | TODO(owner) |
| Release | Behind a flag with a tested off-switch; `ai-governance:check` and `model-cards:check` green | Engineering |
| Monitor | Usage and cost (`ai_usage_logs`), call-quality review, drift scan for voice disclosure | Row owner |
| Change | Any change of model id, provider order, prompt that adds a data class, or region re-opens the card (section 5) | Row owner |
| Retire | Remove route, revoke key, vendor-side deletion request, update card status and sub-processor list | TODO(owner) |

## 4. What every card must show

Purpose · data sent · region · failure modes · evals (the five asked for), plus owner, risk class, vendor terms and change log. The template is [`model-card-template.md`](./model-card-template.md). Sections 1–4 of a vendor card are generated and anchored to code; if a cited line disappears the check fails, so a card cannot keep describing old code.

## 5. Change triggers (re-review the card)

1. New or changed model id (`DEFAULT_*MODEL` constants, `*_MODEL` env defaults).
2. A provider is added to, removed from or reordered in a routing chain.
3. A call site starts sending a new data class (audio, images of people or homes, payment or banking data, children's data) — needs owner approval per the AI policy.
4. Vendor terms, sub-processor list or region change.
5. A vendor-side setting changes inside Vapi (STT, LLM, TTS, recording) — record it in the Vapi card section 5 on the same day.
6. After any AI incident touching the vendor (policy section 6).

Review interval: the AI policy proposes at most **6 months** (TODO(owner) to confirm).

## 6. Evaluation requirements

| Item | Rule |
|---|---|
| Minimum before a new model serves production traffic | TODO(owner): define suites and pass thresholds |
| Existing assets to build on | `ai-core/evalHarness.ts`, `ai-core/guardrails.test.ts`, `eval/site-assistant.redteam.json`, `eval/vertical-ai/`, `eval/emergency-golden/`, `eval/voice-redteam/` (`npm run test:redteam`), `scripts/interpreter-eval.mjs`, `scripts/eval-voice-log.mjs` |
| Where results go | Section 7 of the vendor card (date, suite, result, evidence link). The repo stores assets, not results |
| Voice | Quarterly red-team per `docs/security/voice-redteam-playbook.md` |

## 7. Gaps found while building the cards (verified in this snapshot)

| # | Finding | Evidence | Action |
|---|---|---|---|
| 1 | The STT provider/model of live phone assistants is not set in code (no `transcriber: {` literal). | Vapi card, section 2 | TODO(owner): record from Vapi dashboard |
| 2 | `openai` appears only as a model-provider name inside Vapi payloads, so `inventory.mjs` does not detect it. | `model-cards/openai-via-vapi.md` | Extend `PROVIDERS` matching or keep the card as the record |
| 3 | The Anthropic and Cohere chat adapters are registered but are in no static routing chain. | `anthropic.md`, `cohere.md` (section 2) | TODO(owner): confirm whether runtime overrides use them |
| 4 | `openrouter/auto` lets OpenRouter pick the downstream model. | `openrouter.md` | TODO(owner): decide if an unpinned last-resort model is acceptable for the data in those tasks |
| 5 | If the disclosure plan cannot be built, the inbound first message is sent without the AI disclosure. | `vapi.md` section 4; see also `../compliance/state-ai-laws.md` | TODO(owner): decide fail-closed vs fail-open |
| 6 | `ai-policy.md` links to `ai-system-register.md`, which does not exist in this snapshot (`../compliance/voice-consent-and-ai-disclosure.md` does exist). | `find docs -name "ai-system-register*"` returns nothing | Create the register or fix the link |
| 7 | Knowledge search calls Cohere v2 directly while the adapter uses v1 (two integration paths for one vendor). | `cohere.md` section 3 | Informational |
| 8 | Many Gemini call sites bypass the gateway (and therefore its routing, caching and optional AI Security layer). `npm run check:direct-llm` tracks this as existing debt. | `gemini.md` section 1, `ai-policy.md` section 2 rule 4 | Existing debt; no new direct calls |

## 8. Roles

| Role | Person | Backup |
|---|---|---|
| Policy owner | TODO(owner) | TODO(owner) |
| Card owner per vendor | TODO(owner) (named on each card) | TODO(owner) |
| Counsel (risk class, terms, transfers) | TODO(counsel) | TODO(counsel) |

## 9. Open decisions

1. Owners and approval workflow (section 8).
2. Eval thresholds (section 6).
3. Whether to add `npm run ai-governance:model-cards:check` to CI next to `ai-governance:check` (`.github/workflows/ci.yml`).
4. Review interval (section 5).
5. Fail-closed behaviour for missing disclosure (gap 5).
