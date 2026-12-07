# Model card — <vendor / model>

> **DRAFT — not approved.** Copy this file to `docs/ai/model-cards/<slug>.md` only for a vendor the generator cannot cover. For any vendor found in code, add it to `CARD_VENDORS` in `scripts/ai-governance/gen-model-cards.mjs` and run `npm run ai-governance:model-cards` instead: sections 1–4 are then generated from source and checked in CI.
> **TODO(owner)** = a fact only the business can supply. **TODO(counsel)** = a legal or contractual judgement. Never fill a cell from memory or from a vendor's marketing page; link the evidence.

| Field | Value |
|---|---|
| Vendor / product | TODO(owner) |
| Kind (LLM / embedding / STT / TTS / voice platform) | TODO(owner) |
| Card owner | TODO(owner) |
| Approved by / date | TODO(owner) |
| Last reviewed (YYYY-MM-DD) | TODO(owner) |
| Risk class | TODO(counsel) |
| Vendor exit plan | `docs/vendor-exit/<vendor>.md` or TODO(owner) |

## 1. Purpose and where it is used
Features and edge functions that call it (path list). Why this vendor and not the alternatives: TODO(owner).

## 2. Models and configuration
Model ids and where they are set · environment variable **names** (never values) · endpoints/hosts · timeouts · routing position (task → order).

## 3. Data sent
| Data class | Example field / source | Redacted before sending? | Evidence (path:line) |
|---|---|---|---|
| Text prompts | | | |
| Audio | | | |
| Images / documents | | | |
| Personal data of callers / customers | | | |
| Tenant scoping (`accountOwnerId` / RLS) applied to the prompt | | | |

## 4. Failure behaviour
Timeouts and retries · fallback provider · what the user or caller experiences when it fails · what happens to compliance steps (for example AI disclosure) when it fails · runbook link.

## 5. Region and residency (human-confirmed)
| Item | Value |
|---|---|
| Processing region(s) contractually committed | TODO(owner) |
| Region setting actually configured at the vendor | TODO(owner) |
| Cross-border transfer mechanism | TODO(counsel) |

## 6. Vendor terms (retention, training, sub-processing)
| Item | Value |
|---|---|
| Prompt / audio retention at vendor | TODO(counsel) |
| Vendor trains on Vireek or customer data? | TODO(counsel) |
| Zero-retention / opt-out configured | TODO(owner) |
| DPA / sub-processor listing | TODO(counsel) |

## 7. Evaluation results
| Date | Suite / asset | Result | Evidence | Run by |
|---|---|---|---|---|
| — | — | no result recorded | — | TODO(owner) |

## 8. Known issues and incidents
| Date | Description | Register / incident link | Status |
|---|---|---|---|
| — | none recorded | — | — |

## 9. Change log
| Date | Change | By |
|---|---|---|
| — | card created | — |
