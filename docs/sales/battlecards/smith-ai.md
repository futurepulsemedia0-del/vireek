# Battlecard: Smith.ai

Owner: TODO(owner). Status: DRAFT, internal sales use only. Not legal advice; `[COUNSEL]` = needs counsel review, `[VERIFY]` = confirm before saying it to a buyer.
Facts source: `src/lib/competitors.ts` (slug `smith-ai`) and `src/lib/alternatives.ts` (slug `smith-ai`, `reviewedOn` 2026-10-08). Only facts from those files are used. No prices or percentages appear here.

## 1. Snapshot

| | |
|---|---|
| What they are | Virtual receptionist service combining AI call handling with live, North America-based human agents, for professional services broadly (law firms, agencies, consultants, real estate). |
| Built for | Professional-service businesses across industries that want AI with live human backup, priced per call handled. |
| Type | Answering service / AI receptionist. **Head-on competitor** for the phone. |
| Where we overlap | Answering, screening and booking calls. |
| Where we don't | They offer a live human layer; we are pure AI. They are general-purpose; we focus on home-service trades. |

## 2. When we win
- The buyer is a home-service contractor handling emergencies, estimates and bookings.
- They want an agent trained on HVAC, plumbing and electrical language.
- They prefer a simple AI-only setup with no live-agent layer to configure.
- Calls are about dispatching a technician more than intake and screening.

## 3. When to step back (they win)
- A professional-services firm wanting live human backup on complex calls.
- The buyer values a human voice available whenever a caller needs one.
- Calls are mainly intake and screening.

## 4. Objections
| Buyer says | Honest answer (repo facts only) | Do not say |
|---|---|---|
| "Smith.ai has real people." | True, and that is their model. We are pure AI; if a person backing the AI matters most, their model fits better. | That humans are unnecessary or inferior. |
| "Is Vireek AI-only?" | Yes: a pure-AI voice receptionist, no live-agent layer. | Hidden human fallback unless it exists `[VERIFY]`. |
| "Will callers know it's AI?" | Sarah is an AI voice agent. Run it on your own calls and judge how it sounds. | "Callers can't tell." |
| "What about cost?" | Compare both against your own expected call volume; confirm current rates with each provider. | Any competitor price, or "cheaper" without a like-for-like quote `TODO(owner)`. |
| "Can I try it first?" | Yes, a free trial; let Vireek answer a share of your real calls while your current service stays. | Trial terms beyond what the product page states `[VERIFY]`. |

## 5. Landmines
- **Per-call framing.** Our copy contrasts their per-call billing with "no per-call math". The repo also has per-minute overage and 100-minute top-up packs (`docs/OVERAGE_AND_TOPUPS.md`, `src/lib/pricing.ts`). Do not claim we have no usage-based cost without checking the current plan rules `[VERIFY]` `TODO(counsel)`.
- "Pure AI means nothing to configure" vs their live layer is positioning; avoid implying quality differences.
- Their industries (law firms etc.) are from our own summary `[VERIFY]`; do not criticise their legal-intake quality.
- Do not state their pricing structure as fact beyond "commonly billed per call handled" `[VERIFY]`.

## 6. Proof needed
| Claim we want to make | Evidence required | Owner | Status |
|---|---|---|---|
| "Trained on trade-specific emergencies." | Evaluation set of real or realistic trade calls and results (`TODO(owner)`). | TODO(owner) | missing |
| "Cost is more predictable at high volume." | Like-for-like cost model using current public rates from both vendors, sourced. | TODO(owner) | missing |
| "Pure AI is enough for home-service calls." | Trial outcomes: share of calls resolved without a human, measured (no figure until measured). | TODO(owner) | missing |

## 7. Sources and freshness
- Data last reviewed 2026-10-08 `[VERIFY]` re-check Smith.ai's public site before each use.
- Public-facing comparison copy: `TODO(counsel)` review.
