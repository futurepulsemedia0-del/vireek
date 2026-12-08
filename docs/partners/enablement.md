# Partner enablement kit

Training, sales sheet, demo script and certification checklist for Vireek partners. Companion to [program.md](./program.md) (tiers, requirements, certification) and [channel-conflict.md](./channel-conflict.md).

Labels (same as program.md): **Built** = exists in the repo and is cited. **PROPOSED** = starting point, not enforced. **TODO(owner)** = Vireek must supply it. **TODO(counsel)** = needs a lawyer. **[VERIFY]** = check in the live system before promising it.

Nothing here invents company facts. Every `TODO` below is an input only the owner can provide. This is a template, not partner-facing copy: do not publish before the TODOs are filled and counsel has seen section 3.

---

## 1. What is reused

No new LMS and no new course engine.

| Piece | Where | Status |
|---|---|---|
| 5 lessons | `src/lib/partnerAcademy.ts` (`PARTNER_LESSONS`), page `/partner-portal/certification` | Built |
| Quiz, 6 questions, 80% pass, enforced server-side | `record_partner_certification` | Built |
| Lesson progress | table `partner_academy_progress` (own rows only) | Built |
| Certificate | table `partner_certifications`, page `/partner-portal/certificate` | Built |
| Pitch, objection answers, email templates | page `/partner-portal/resources` | Built |
| Enablement checklist (progress view) | `PartnerEnablementChecklist` on the Resources page, `src/lib/partnerEnablement.ts` | Built (this change) |
| Longer exam, practical task, staff sign-off | program.md section 5 | PROPOSED, not built |

## 2. Training path

| Step | What the partner does | Where | How completion is known |
|---|---|---|---|
| 1 | Read the program rules (tiers, commission, conduct) | TODO(owner): decide the partner-facing copy of program.md | Not tracked |
| 2 | Complete the 5 lessons | Certification page | Automatic (`partner_academy_progress`) |
| 3 | Read the one-pager and the objection answers | Resources page | Self-reported tick |
| 4 | Run the demo (section 4) once end to end with a colleague | Own environment | Self-reported tick |
| 5 | Pass the quiz | Certification page | Automatic (`partner_certifications`) |
| 6 | Agency tier only, PROPOSED: exam and practical task | Not built | Staff sign-off, not built |

Deadlines (PROPOSED in program.md): Agency completes the academy within 30 days and certifies within 60 days of approval; recertify every 12 months. Recertification expiry is **not** tracked: `partner_certifications` has no expiry column.

## 3. Sales sheet (fill-in template)

Use only statements already approved in the repo (lesson text and `/partner-portal/resources`). Everything else stays a TODO until supplied.

```
VIREEK — <one-line description>                          [Built: academy lesson 1]
  Vireek is an AI phone agent and dispatch platform for home-service businesses
  that miss calls while they are on jobs.

WHO IT IS FOR                                            [Built: academy lesson 1]
  Owner-operators and small teams with steady inbound calls who lose bookings
  to voicemail. Not for businesses that need leads generated for them.

WHAT IT DOES                                             [Built: academy lesson 2]
  Answers calls the business cannot take, qualifies the caller, quotes from the
  business's price book when possible, books the job onto the dispatch board.

PRICING
  See the live pricing page: https://vireek.com/pricing. Never quote from memory.

SETUP
  TODO(owner): approved setup-time statement. The academy says "same-day for
  most businesses" [VERIFY] before it goes on a printed sheet.

PROOF POINTS
  TODO(owner): real, documented results only. No customer names, quotes or
  numbers until the owner supplies them with permission.

HOW TO START
  Partner link: {{referral_link}} (from the Overview tab).

PARTNER CONTACT
  <partner name, email, phone>

LEGAL FOOTER
  TODO(counsel): relationship disclosure and claims wording.
```

**Never say** (from the academy and program.md section 4): guarantees of revenue, call volume or ranking; custom discounts, contract terms or SLAs beyond `/pricing` and `/sla`; anything about integrations not listed on the live site [VERIFY].

## 4. Demo script (fill-in template)

Length and audience are TODO(owner). Steps follow the product behaviour the academy already describes.

**Before the demo**
- Demo environment: TODO(owner). The repo seeds a demo account through `20260821101216_seed_demo_data.sql` and `demo-seed.sql`, but `docs/LOCAL_SEED.md` marks both **dev/staging only**. Never demo on a production account or show a real customer's data.
- Demo phone number to call: TODO(owner).
- Open the live pricing page in a tab.

| # | Step | Say / show | Check |
|---|---|---|---|
| 1 | Qualify | Ask: how many calls per week go unanswered, who answers after hours, what a missed emergency call costs. Lead with the missed-call cost, not the technology. | Prospect fits the best-fit profile |
| 2 | Place a call | Call the demo number; let the agent answer | Call is answered in the business's voice |
| 3 | Qualification and quote | Show the caller being qualified and a quote from the price book | Quote comes from the demo price book |
| 4 | Booking | Show the job landing on the dispatch board | Job visible |
| 5 | Setup | Explain forwarding an existing number; state setup time only as approved in section 3 | No new number or hardware promised unless verified |
| 6 | Plans | Open `/pricing`; do not improvise numbers | Quote read from the page |
| 7 | Close | Share the partner link; no discount, no custom term | Link is the partner's own |

Objection answers: use the Resources page verbatim. If asked for anything outside it, route to the Vireek team.

## 5. Certification checklist

**Partner checklist (all tiers)**
- [ ] 5 lessons completed
- [ ] Quiz passed (80% or more); certificate shown on the Certification page
- [ ] One-pager and objections read
- [ ] Demo run once end to end
- [ ] Sales sheet filled with own contact; no unapproved claims added

**Agency tier, PROPOSED (program.md section 5, not built)**
- [ ] Exam: 45 questions, 90 minutes, 80% overall and at least 60% per part
- [ ] Practical task scored by staff against a rubric (TODO(owner): rubric)
- [ ] Certificate valid 12 months; revoked on conduct breach

**Staff sign-off (PROPOSED)**: reviewer, date and result recorded. There is no table or screen for this yet.

## 6. Tracking in the partner portal

Built in this change, using existing tables only.

- **Derived, automatic:** "lessons done" from `partner_academy_progress` rows that match `PARTNER_LESSONS`; "certificate" from `partner_certifications`.
- **Self-reported:** two ticks stored in `partner_academy_progress` with `lesson_id` = `enablement:resources-read` and `enablement:demo-rehearsed`. The existing own-row policies already allow this. No migration. Nothing else reads those ids.
- Self-reported ticks are the partner's own statement. They unlock nothing and are not evidence of certification.

**Not tracked:** staff visibility of partner progress (the table has no staff read policy), exam parts, practical task, sign-off, recertification dates, team members' progress.

## 7. Open decisions

| # | Decision | Needed from |
|---|---|---|
| 1 | Partner-facing delivery of this kit (PDF, portal page, or both) | Owner |
| 2 | Setup-time statement, proof points, demo number and environment | Owner |
| 3 | Claims and disclosure wording on the sales sheet | Counsel |
| 4 | Whether staff need a progress view (adds a staff read policy and a screen) | Program owner |
| 5 | Build the Agency exam, practical rubric and recertification expiry, or keep the quiz only | Program owner |
