# Battlecard: Jobber

Owner: TODO(owner). Status: DRAFT, internal sales use only. Not legal advice; `[COUNSEL]` = needs counsel review, `[VERIFY]` = confirm before saying it to a buyer.
Facts source: `src/lib/competitors.ts` (slug `jobber`) and `src/lib/alternatives.ts` (slug `jobber`, `reviewedOn` 2026-10-08). Only facts from those files are used. No prices or percentages appear here.

## 1. Snapshot

| | |
|---|---|
| What they are | Scheduling, quoting and invoicing software for small home-service businesses that want a simple system without much configuration. |
| Built for | Small owner-operator and small-crew businesses wanting straightforward quoting, scheduling and invoicing. |
| Type | Field-service software. **We sit in front of it; we do not replace it.** |
| Where we overlap | Booking and SMS confirmations (they are "partial" on automated SMS confirmations in our table `[VERIFY]`). |
| Where we don't | Answering the phone and holding a conversation; detecting emergencies from caller language. They do not answer calls. |

## 2. When we win
- Calls go unanswered nights, weekends or during busy job-site hours.
- The buyer would rather have a trade-trained receptionist than a generic answering script.
- The buyer wants phone coverage without changing how jobs are run.
- The buyer is tired of retyping voicemail notes into the scheduler.

## 3. When to step back (they win)
- The buyer mainly needs simple quoting, scheduling and invoicing for a small crew.
- They already answer almost every call, in person or through a service.
- The phone is not where they lose work.

## 4. Objections
| Buyer says | Honest answer (repo facts only) | Do not say |
|---|---|---|
| "I use Jobber, do I still need you?" | If calls are answered and booked reliably, maybe not. If any go to voicemail, we catch those and book them onto your calendar. | That they must switch. They solve different problems. |
| "Is Jobber an AI receptionist?" | No: scheduling, quoting and invoicing. It does not answer the phone. | Anything negative about their quoting or scheduling quality. |
| "Will this break my Jobber setup?" | Nothing about the setup has to change; no migration of jobs, customers or invoices. `[VERIFY]` the exact sync with Jobber before promising live calendar booking into it. | "Books straight into Jobber" without confirming the integration. |
| "Voicemail works fine for me." | Callers with an urgent problem usually try the next company rather than leave a message (our site copy; no figure available). | Any percentage of callers lost. |

## 5. Landmines
- Our table gives both sides "yes" on simple, published pricing. Do not use price as a differentiator against Jobber.
- "Sends automated SMS confirmations: Jobber partial" is a claim about their feature depth `[VERIFY]` before using.
- The summary of their typical customer size contains a numeric range of trucks in `competitors.ts`; do not repeat it as a fact about their market without a source `TODO(owner)`.
- Booking into Jobber specifically: see Proof needed.

## 6. Proof needed
| Claim we want to make | Evidence required | Owner | Status |
|---|---|---|---|
| "Works alongside your Jobber account." | Documented, tested integration or export (`TODO(owner)`: confirm which exists). | TODO(owner) | missing |
| "Voicemail loses jobs." | A sourced statistic or our own measured trial data. Without it, keep it qualitative. | TODO(owner) | missing |
| "Trade-trained beats a generic script." | Side-by-side call samples on real trade calls, with consent `TODO(counsel)`. | TODO(owner) | missing |

## 7. Sources and freshness
- Data last reviewed 2026-10-08 `[VERIFY]` re-check Jobber's public site before each use.
- Public-facing comparison copy: `TODO(counsel)` review.
