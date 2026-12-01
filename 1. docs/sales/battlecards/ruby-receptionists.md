# Battlecard: Ruby Receptionists

Owner: TODO(owner). Status: DRAFT, internal sales use only. Not legal advice; `[COUNSEL]` = needs counsel review, `[VERIFY]` = confirm before saying it to a buyer.
Facts source: `src/lib/competitors.ts` (slug `ruby-receptionists`) and `src/lib/alternatives.ts` (slug `ruby`, alias `ruby-receptionists`, `reviewedOn` 2026-10-08). Only facts from those files are used. No prices or percentages appear here.

## 1. Snapshot

| | |
|---|---|
| What they are | Live, human virtual receptionist and chat service for small businesses across many industries: agents answer, screen, take messages and can schedule appointments; typically billed in minute bundles. |
| Built for | Small businesses, not trade-specific, wanting a live human voice with pricing that scales with call minutes. |
| Type | Answering service (human). **Head-on competitor** for the phone. |
| Where we overlap | Answering and screening calls, scheduling. |
| Where we don't | They give a live human on every call; we do not. They are not trade-trained. |

## 2. When we win
- The buyer wants instant answers with no wait for an available agent.
- They want booking and emergency triage built around the trades.
- They would rather not see cost climb with every extra minute on the phone `[VERIFY: see landmines]`.

## 3. When to step back (they win)
- The buyer wants a live human voice on every call.
- Calls are mostly general messages and screening, not dispatch.
- They are happy with how per-minute pricing works for their volume.

## 4. Objections
| Buyer says | Honest answer (repo facts only) | Do not say |
|---|---|---|
| "A human sounds more natural." | A fair point: a live agent is a real person. What we offer is consistency and trade depth on every call, with no agent availability to wait on. | That AI sounds equal to a human. |
| "Is Ruby AI?" | No, live human receptionists. We are pure AI. | Anything about their staffing or quality. |
| "Is Vireek cheaper?" | Depends on your call volume and the plan compared; confirm current rates with each provider. | "Cheaper", any price or saving. |
| "Can I keep Ruby for some calls?" | Yes. Some businesses keep a human service for calls where a person matters most, and use Vireek for after-hours and overflow. | That they must cancel first. |
| "Will callers know it's AI?" | Sarah is an AI voice agent; try it on your own calls. | "Callers can't tell." |

## 5. Landmines
- **Per-minute framing.** Our copy contrasts their minute billing with "no per-minute math", and our table marks "cost scales with call minutes" as "no" for us. The repo has per-minute overage and 100-minute top-ups (`docs/OVERAGE_AND_TOPUPS.md`, `src/lib/pricing.ts`). Do not repeat that line before checking current plan rules `[VERIFY]` `TODO(counsel)`.
- Our table rates Ruby only "partial" on instant answering, booking and CRM sync: unsourced `[VERIFY]`. Do not say agents "keep callers waiting".
- Ruby is the one competitor whose "live human on every call" we concede in our own table. Never claim parity.
- Never quote their minute-bundle rates or overage cost.

## 6. Proof needed
| Claim we want to make | Evidence required | Owner | Status |
|---|---|---|---|
| "Answers instantly with no wait." | Measured answer latency/pickup data from production (`TODO(owner)`; no figure until measured). | TODO(owner) | missing |
| "Trade-specific handling beats general agents." | Side-by-side calls on real trade emergencies, with consent `TODO(counsel)`. | TODO(owner) | missing |
| "Cost doesn't climb with volume." | Current plan and overage rules reviewed against this claim; likely needs rewording. | TODO(owner) | missing |

## 7. Sources and freshness
- Data last reviewed 2026-10-08 `[VERIFY]` re-check Ruby's public site before each use.
- Public-facing comparison copy: `TODO(counsel)` review.
