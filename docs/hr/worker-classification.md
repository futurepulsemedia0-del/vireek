---
owner: TODO(owner)
last_tested: never
next_test: TODO(owner)
---

# Worker classification review — fill-in template

> Record keeper only. Vireek does not decide, score or verify whether someone is an employee or a contractor.
> Everything below marked `TODO(counsel)` needs a lawyer in the places you operate. Do not rely on this page as legal advice.

## What the feature does
- **Where:** `/dashboard/hr` → *Classification* tab (account owner only).
- **Per person you record:** what the business decided (employee / contractor / needs advice), the basis in your own words, a yes / no / not sure fact checklist, the review date and the next review date.
- **History is kept.** A review is never edited; a new review is added. The latest one is the current record.
- **Reminder:** the next review defaults to 12 months out and can never be set further than 366 days. An in-app notification is created within 14 days of the due date. It names the person and never states the recorded status.
- **Payroll cross-check:** if payroll says W-2 and the HR record says contractor (or the reverse), the tab shows a neutral "records differ" note. It does not say which is right.

## What it deliberately does not do
- No score, weighting, count or colour that points toward a status.
- No automatic change to payroll (`employees.employment_type`), pay rules (`labor_worker_classifications`) or the hire gate.
- No access for admins, managers or technicians. Owner only, enforced by row-level security.

## Checklist wording (`v1-draft`)
Neutral fact statements in `src/lib/hrClassification.ts` (`FACTOR_GROUPS`). Each review stores the wording version it used.
TODO(counsel): approve, replace or extend per jurisdiction, then bump `FACTOR_SET_VERSION`.

## Fill in before relying on it
| Item | Value |
|---|---|
| Business owner of this process | TODO(owner) |
| Advisor / counsel to ask when a record says "needs advice" | TODO(counsel) |
| Jurisdictions where you engage contractors | TODO(owner) |
| Tests that apply in those jurisdictions (names, source links) | TODO(counsel) |
| Approved checklist wording and version | TODO(counsel) |
| How long review history is kept, and who may export it | TODO(counsel) |
| What to do when payroll and HR records differ | TODO(owner) |

## Monthly routine (suggested, edit freely)
1. Open the tab. Clear anything marked *overdue*.
2. For each "needs advice" record, note who you asked and when in the basis of the next review.
3. After any change in a person's duties, schedule, tools or pay, record a new review without waiting for the date.

## Open decisions
- People who were **never reviewed** get no reminder (a reminder needs a review row to attach to). They show as "Not yet reviewed" on the tab. Decide whether to add a one-off nudge.
- Whether a "contractor" record should block or warn when an employee is moved to payroll type W-2. Today it only shows a note.
