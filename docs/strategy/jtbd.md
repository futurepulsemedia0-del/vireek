# Jobs-to-be-Done (JTBD)

Owner: TODO(owner) **[VERIFY: no product/strategy owner is named in `docs/OWNERS.md`]**. Status: DRAFT.
**Every job below is a HYPOTHESIS seeded from features that already exist in this repository. None is validated by customer evidence.** Nothing here is a customer quote, statistic or claim; do not use it externally.

Related: `docs/sales/win-loss-interview-guide.md` (where validation evidence comes from), `docs/GLOSSARY.md` (terms), `docs/ROUTES.md` (screens cited below), `docs/product-surface.md` (what is main product vs Labs).

## 1. How to read this

Format per job: **Situation** (when it arises) -> **Motivation** (why they care) -> **Outcome** (what "done" looks like to them) -> **Current workaround** (what they plausibly do today). Workarounds are guesses about the market, not observations.

| Column | Meaning |
|---|---|
| Seed | Existing feature or doc the hypothesis was derived from (verified to exist when this file was written). |
| Status | `H` = hypothesis, `V` = validated, `X` = rejected. Everything starts at `H`. |
| Test | The cheapest way to confirm or kill it (see section 7). |

Roles follow the repo: owner and dispatcher are the default audiences (`src/lib/surface/surface.manifest.json`), technicians use `/tech/*`, homeowners use token pages (`/portal/:token`, `/quote/:token`, `/emergency/:token`).

## 2. Owner (account owner / business owner)

| # | Situation | Motivation | Outcome | Current workaround (guess) | Seed | Status | Test |
|---|---|---|---|---|---|---|---|
| O1 | Calls arrive while the crew is on jobs, after hours or on weekends. | Each unanswered call may be a lost job. | Every call is answered, triaged and, where appropriate, booked without the owner picking up. | Voicemail, personal phone, a human answering service. | Sarah (AI receptionist), `docs/VOICE_PERSONA_BIBLE.md` | H | Interview: "what happened to your last missed call?" |
| O2 | Considering handing real calls to an AI. | Fear of losing control or embarrassing the business. | Evidence of how Sarah would have handled real calls before it ever speaks. | Trial by asking friends to call; refusing to try. | Shadow Mode, `docs/SHADOW_MODE.md`, `/dashboard/shadow-mode` | H | Compare trial-to-live conversion for Shadow Mode accounts vs others (`TODO(owner)`: confirm data exists). |
| O3 | Month end or after a job: money is owed. | Cash flow and fewer awkward collection calls. | Customers pay quickly, card details never touch the owner's systems. | Chasing by phone/text, separate payment app. | Pay-by-phone `docs/pci-pay-by-phone.md`, `docs/PAY_BY_BANK.md`, `/dashboard/invoicing` | H | Interview: "how did your last unpaid invoice get resolved?" |
| O4 | Running the business across several tools. | Fewer tools, less double entry, trustworthy numbers. | Calls, jobs, invoices and accounting data agree without retyping. | Spreadsheets, manual re-entry, separate CRM/accounting tools. | Integrations (`docs/INTEROP.md`, `docs/BI_EXPORT.md`, `docs/PAYROLL_CONNECTORS.md`) | H | Ask which tool is the system of record today and what is retyped weekly. |

## 3. Dispatcher / office staff

| # | Situation | Motivation | Outcome | Current workaround (guess) | Seed | Status | Test |
|---|---|---|---|---|---|---|---|
| D1 | A new job arrives and several technicians could take it. | Fast, defensible assignment without phone tag. | The right technician is assigned quickly, with the reason visible. | Mental model, group texts, whiteboard or spreadsheet. | `src/pages/DispatchBoardPage.tsx`, `docs/DISPATCH_OPTIMIZER.md`, `/dashboard/assignment-rules` | H | Shadow a dispatcher for one shift; log how each assignment was decided. |
| D2 | Many urgent calls at once (storm, outage). | Keep control when volume spikes. | Triage by urgency and capacity, nobody forgotten. | Everyone calls everyone; priorities live in heads. | `docs/mass-incident-mode.md`, `/dashboard/emergency-ops` | H | Ask for the last surge day and what broke. |
| D3 | Technician and customer need to exchange updates on a job. | Stop being the human relay. | Updates are attached to the job, visible to the office. | Personal texts and calls. | `/dashboard/field-messages`, `/tech/messages/:jobId` | H | Count channels used on one recent job. |

## 4. Technician

| # | Situation | Motivation | Outcome | Current workaround (guess) | Seed | Status | Test |
|---|---|---|---|---|---|---|---|
| T1 | Starting the day / between jobs. | Know where to go, what to bring, what the customer said. | A clear schedule and job brief on the phone. | Texts from the office, paper tickets. | `/tech/today`, `/tech/job/:jobId`, `/tech/schedule` | H | Ride-along: what do they open first each morning? |
| T2 | On site, stuck on a diagnosis or unfamiliar equipment. | Fix it first time, without a second visit or a risky guess. | Fast, trustworthy guidance, or a senior colleague's help. | Phone a colleague, search the web, manuals. | `/dashboard/diagnosis-copilot`, `/dashboard/live-copilot`, `/dashboard/expert-assist`, `docs/BLUETOOTH_INSTRUMENTS.md` | H | Ask for the last time they were stuck and who they called. |
| T3 | Truck is missing a part. | Avoid an extra trip. | Know what is on the truck and request transfers. | Calling around, driving to a supply house. | `/tech/truck-stock`, `/tech/truck-transfers` | H | Ask how often a job is delayed by a missing part (`TODO(owner)`: do not quote a number until measured). |
| T4 | Customer speaks another language. | Be understood, avoid mistakes and conflict. | Both sides understand the work and the price. | Gestures, a family member translating, phone apps. | `docs/INTERPRETER.md` | H | Ask how many customers per week need it; in which languages. |

## 5. Homeowner / customer

| # | Situation | Motivation | Outcome | Current workaround (guess) | Seed | Status | Test |
|---|---|---|---|---|---|---|---|
| H1 | Something broke (no heat, leak) and they call a business. | Get a human-quality response now; stress is high. | A real answer, clear urgency handling, a booked time. | Call the next company on the list. | Sarah + `/emergency/:token` (`EmergencyTriagePage`) | H | Interview recent callers (with consent, `TODO(counsel)`: consent and call-recording rules). |
| H2 | They received a quote. | Understand what they are paying for and decide without pressure. | Review and accept online, with clear scope. | Reply by text/email, ask a friend. | `/quote/:token` (`QuoteAcceptPage`), `docs/ESIGNATURE_EVIDENCE.md` | H | Observe a real quote review session. |
| H3 | After the visit: payment and records. | Pay easily, keep a record for warranty or resale. | Simple payment and a history they can find later. | Cheque/card on site, paper receipts, own filing. | `/portal/:token`, `/portal/:token/history`, `docs/PAY_AND_CAPITAL.md` | H | Ask what they keep and where. |

## 6. Cross-role tensions to test

- Owner wants automation (O1/O2); homeowner may want a human (H1). Test whether callers tolerate AI when the outcome is a booked job. `TODO(owner)`: decide how to measure.
- Dispatcher control (D1) vs automated assignment: which assignments must a human approve?
- Technician tools (T2) are only valued if the owner buys them: who is the buyer for Copilot features? **[VERIFY]**

## 7. Validation plan (fill in)

| Step | Who | When | Evidence stored |
|---|---|---|---|
| 5 interviews per role, using the job as the starting point (not features). | TODO(owner) | TODO(owner) | Notes, no personal data (see win-loss guide section 2). |
| Mark each job `V` / `X`, record the quote-free reason. | TODO(owner) | after interviews | This file, one dated line per change. |
| Promote validated jobs to positioning and battlecards (`docs/sales/battlecards/`). | TODO(owner) | after validation | Link from the battlecard "Proof needed" section. |

## 8. Open decisions (what I need from the owner)

1. Named owner of this document (`docs/OWNERS.md` has no product owner).
2. Priority roles to interview first.
3. Consent wording and recording rules for interviewing real callers `TODO(counsel)`.
4. Whether any Labs-only features (see `docs/product-surface.md`) should be excluded from jobs (none were used as seeds here, but confirm).
