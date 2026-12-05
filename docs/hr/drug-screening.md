---
owner: TODO(owner)
last_tested: never
next_test: TODO(owner)
---

# Optional drug-screening step — fill-in template

> Status and consent date only. Vireek gives no legal advice and records no legal conclusion.
> Every `TODO(counsel)` below must be completed by a lawyer for each place you hire. Leave the step unused until then.

## What exists
- **Hiring flow:** Talent Network (postings → applications → offer → hire). The step appears on the applicant panel for the **account owner only**.
- **Stored per application:** status (`not_required`, `pending`, `passed`, `failed`), the date the candidate consented, an optional short form reference, who recorded it and when. A log keeps each status change (statuses only).
- **Never stored:** results, substances, lab or vendor names, specimen ids, reports, documents, notes.
- **Rules in the database:** consent date first; only during an open offer or after hire; owner only; no client writes.
- **Not connected to:** the hire checklist, the background-check step, rejection reasons, or any applicant view managers can open. A status never allows or blocks a hire.
- **Vireek's own staff hiring** (`job_applications`) is a separate flow and is not changed.

## Jurisdiction notes (blank on purpose)
| Place | May you screen this role? | When in the process | Consent and notice wording | What may be done with a result | Retention | Adverse-action steps | Counsel sign-off (name, date) |
|---|---|---|---|---|---|---|---|
| TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |

## Fill in before use
| Item | Value |
|---|---|
| Who at the business decides screening is used | TODO(owner) |
| Roles it applies to, and why | TODO(owner) |
| Provider you use outside Vireek | TODO(owner) |
| Approved consent form and its version label | TODO(counsel) |
| Where the signed consent and the result are kept (outside Vireek) | TODO(owner) |
| What happens to a candidate who did not pass | TODO(counsel) |

## Open decisions
- **Timing rule:** the database allows recording only during an open offer or after hire, matching the background-check step. Counsel may require a different rule per place.
- **`failed` handling:** Vireek takes no action on it. Decide, with counsel, what the business does and whether the hire gate should ever read this status. Not recommended without advice.
- **Retention:** rows live as long as the application. TODO(counsel): define a deletion period; a scheduled purge is not built.
- **Candidate visibility:** the candidate cannot see this status in Vireek. TODO(counsel): whether notice or access rights require otherwise.
