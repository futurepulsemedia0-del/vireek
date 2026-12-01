# Battlecard: ServiceTitan

Owner: TODO(owner). Status: DRAFT, internal sales use only. Not legal advice; `[COUNSEL]` = needs counsel review, `[VERIFY]` = confirm before saying it to a buyer.
Facts source: `src/lib/competitors.ts` (slug `servicetitan`) and `src/lib/alternatives.ts` (slug `servicetitan`, `reviewedOn` 2026-10-08). Only facts from those files are used. No prices or percentages appear here.

## 1. Snapshot

| | |
|---|---|
| What they are | Large, enterprise-grade field service and construction management platform: dispatch, marketing attribution, financial reporting, multi-location management. |
| Built for | Larger home-service operations with dedicated office staff, multiple crews and complex reporting needs. |
| Type | Field-service software. **We sit in front of it; we do not replace it.** |
| Where we overlap | Booking jobs, basic scheduling. Our own feature table rates us "partial" on scheduling, dispatch and invoicing. |
| Where we don't | Answering and holding a live phone conversation 24/7, booking from the call, flagging emergencies from caller language (they have no built-in AI voice receptionist per our files `[VERIFY]`). |

## 2. When we win
- Calls reach voicemail at night, on weekends or while crews are on a job.
- The buyer wants emergencies recognised from what the caller says and booked immediately.
- The buyer wants to fix the phone without migrating operations software (no jobs, customers or invoices need to move).
- A platform that size is more than the buyer needs at the front door.

## 3. When to step back (they win)
- Multiple crews or locations that depend on their dispatch, reporting and financial tooling.
- Calls are already answered reliably; the bottleneck is job management.
- The buyer wants one system of record for operations and is happy with it.

## 4. Objections
| Buyer says | Honest answer (repo facts only) | Do not say |
|---|---|---|
| "We already have ServiceTitan." | Good: keep it. It manages the job once one exists; we answer the call that creates it. No migration needed. | "Replace ServiceTitan." We are not a replacement for its dispatch, reporting or accounting. |
| "Doesn't ServiceTitan answer calls already?" | It is built around managing a job after a call has become a lead; it does not include a built-in AI voice receptionist that holds a live conversation `[VERIFY: re-check their site first]`. | Any statement about what their newest features do without checking. |
| "Why add another tool?" | If every call is answered and booked today, you may not need us. If some go to voicemail, we catch those. | That every ServiceTitan customer misses calls. |
| "You can't do dispatch/invoicing." | Correct, we are "partial" there. That is their strength. | That we match their operations feature set. |

## 5. Landmines
- Our own comparison table says ServiceTitan lacks "transparent, published pricing" and that we have it. This is a comparative claim: `[VERIFY]` both sides and `TODO(counsel)` before repeating it verbally or in writing. Never quote what they cost.
- The "built for small-to-mid-size teams, not just enterprise" row is positioning, not a measured fact. Do not use it to imply they are unsuitable for a small business.
- Do not claim "many ServiceTitan customers lose calls" as a statistic; `competitors.ts` says it as an observation without a source `[VERIFY]`.

## 6. Proof needed
| Claim we want to make | Evidence required | Owner | Status |
|---|---|---|---|
| "Works alongside ServiceTitan; data shows up in your workflow." | Verified integration or documented export path, with test evidence (`TODO(owner)`: confirm what exists; see `docs/INTEROP.md`). | TODO(owner) | missing |
| "Catches calls that would have gone to voicemail." | Trial results from a real ServiceTitan customer, with permission. | TODO(owner) | missing |
| "Easier to start than an enterprise platform." | A sourced setup-effort comparison (`TODO(owner)`: no numbers without a source). | TODO(owner) | missing |

## 7. Sources and freshness
- Data last reviewed 2026-10-08 `[VERIFY]` re-check ServiceTitan's public site before each use.
- Public-facing comparison copy: `TODO(counsel)` review.
