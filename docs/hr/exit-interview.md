# Exit interview

> **Status: TEMPLATE, not approved, not legal advice.** Owner: `TODO(owner)` · Approved by: _pending_ · Last review: _pending_.
> Everything marked `TODO(owner)` is a company decision; everything marked `TODO(counsel)` needs legal review before use.
> It makes no compliance claim (see `src/lib/trust/claims.ts`).
> Optional. The database side is behind the staff flag `hr_exit_interviews` (default **OFF**); the interview itself works without any software.

## 1. Purpose and limits

Learn why people leave, in themes, so leaders can fix recurring causes. It is **not** a performance record, a reference check, or a way to follow up on one person's comments. Nothing said here is used for decisions about the person or about anyone they name.

## 2. Who, when, how

| Item | Decision |
|---|---|
| Offered to | `TODO(owner)` (all leavers? employees only, or contractors too? `TODO(counsel)` for classification) |
| Participation | Offered, never required. Declining is recorded nowhere. |
| Interviewer | Not the leaver's manager or anyone in their reporting line. Role: `TODO(owner)` |
| Timing | `TODO(owner)` (for example before the last day, or a set time after). Not during a dispute or notice-period negotiation without `TODO(counsel)` input. |
| Format and length | `TODO(owner)` |
| Language | The leaver's choice where the interviewer can support it. |

## 3. Confidentiality

Say this to the leaver, in your own words, before any question. It describes what the system actually does; do not promise more.

1. Notes stay with the interviewer, are not saved in Vireek, and are destroyed once themes are coded. Destruction deadline: `TODO(owner)`.
2. Vireek stores only: the calendar **quarter**, a **broad role family**, a **tenure band**, whether the departure was voluntary, and **1 to 5 theme codes**. No name, email, date, quote, manager, team or location.
3. Results are shown only as counts, over completed quarters, and only when at least 5 interviews exist (a theme needs at least 5 mentions to appear). With a small team this means results appear rarely. That is intended.
4. Staff who can use the Vireek staff console can call the recording and summary functions; none can open an individual row.

**Where confidentiality ends.** If the leaver describes harassment, discrimination, a safety risk, a legal violation or a risk to someone's life, the interviewer may not be able to keep it to themselves. Exact wording and the duty to act: `TODO(counsel)`. Route concerns through `../compliance/ethics-channel.md` and, for a security or data incident, `../compliance/policies/incident-response.md`. Tell the leaver this limit up front.

## 4. Question set

Open questions, asked in order, with silence allowed. Do not ask about health, family or pregnancy, religion, age, nationality or any other protected characteristic. If the leaver raises one, listen, do not probe, and code only the theme. Final list and any local-law changes: `TODO(counsel)`.

1. What led you to start thinking about leaving?
2. What, if anything, would have changed your decision?
3. How clear were your role and what success looked like?
4. How did you experience the support and feedback you received?
5. How did you see your growth here, in skills and in career?
6. How did workload and pace affect you?
7. How did pay and benefits compare with what you expected? (Ask about expectations, not amounts. Do not record figures.)
8. How well did remote or flexible work work for you? (See `remote-work-policy.md`.)
9. Which tools or processes helped or got in the way?
10. How did you feel about the company's direction and mission?
11. What should we keep doing?
12. Is there anything else you want us to know?

## 5. Theme coding

Code **after** the interview, from what the person actually said, using only the codes below. Choose 1 to 5. Do not infer motives. Do not code a theme because it is common. If two coders are available, code separately and reconcile (`TODO(owner)`).

| Code | Use when the leaver describes | Do not use for |
|---|---|---|
| `compensation_benefits` | pay, bonus, equity, benefits, or their fairness | workload (use `workload_wellbeing`) |
| `career_growth` | lack of promotion, learning, scope to grow | unclear duties (use `role_clarity_scope`) |
| `management_leadership` | direct manager or senior leadership behaviour, feedback, trust | one-off disagreements on a project |
| `workload_wellbeing` | hours, pace, burnout, on-call load, stress | clinical or health details (do not record) |
| `role_clarity_scope` | unclear responsibilities, shifting goals, mismatch with the job as described | growth wishes (use `career_growth`) |
| `culture_inclusion` | belonging, respect, team dynamics, fairness of treatment | named individuals (do not record; see section 3) |
| `remote_flexibility` | location, schedule or remote-work arrangements | equipment complaints (use `tools_process`) |
| `tools_process` | tooling, process friction, equipment, internal systems | strategy disagreements |
| `mission_strategy` | belief in the product, direction, company stability | day-to-day management |
| `personal_external` | reasons outside work: relocation, study, another offer, a change of path | anything that is really a work cause the person gave |

Role family (one of): `engineering`, `product_design`, `support_success`, `sales_marketing`, `operations_admin`, `leadership`, `other`. Map real titles to these once: `TODO(owner)`. Tenure band: `under_1y`, `1_to_3y`, `over_3y`. Departure type: `voluntary`, `other`.

The codes above are enforced by the database. To add or rename one, write a migration that replaces the constraint and edit this table in the same change; `src/lib/exitInterviews.docs.test.ts` fails if they drift.

## 6. Recording in Vireek

1. A platform admin turns on `hr_exit_interviews` (staff flags page).
2. A staff member calls `staff_record_exit_interview(period, role_family, tenure_band, departure_type, themes[])`. `period` is the first day of the quarter the interview happened in.
3. Leaders read `staff_exit_interview_summary(quarters)` (1 to 8 completed quarters, default 4).

There is no screen yet; call the functions from the staff SQL console or add a staff page later (`TODO(owner)`). Each call writes a `staff_audit_log` row that carries only the view name.

## 7. Data handling

| Topic | Rule |
|---|---|
| Classification | Vireek internal workforce data; register entry `exit_interviews` in `docs/data/ownership-register.data.json` |
| Retention and deletion | `TODO(counsel)`. Rows are anonymous, so they cannot be deleted per person. |
| Corrections | A wrong row cannot be edited by clients. A named approver runs a one-off database fix and records it: `TODO(owner)` |
| Who sees results | Aggregates only, to `TODO(owner)` (for example leadership team). Do not forward raw interviewer notes. |
| Employee-data law | Notice, lawful basis, works-council or employee-representative involvement and cross-border transfer: `TODO(counsel)` per jurisdiction |
| Residual risk | Even coarse fields can single out a person in a very small team. Keep the cohort rule; do not publish role-level or tenure-level cuts. Recording the same person twice cannot be detected, because nothing identifies them. |

Related: `../compliance/policies/onboarding-offboarding.md`, `../compliance/policies/data-classification-retention.md`, `../compliance/policies/acceptable-use.md`.

## 8. What the owner must supply

- [ ] Who is eligible, who interviews, and when (section 2)
- [ ] Notes destruction deadline and the confidentiality wording, reviewed by counsel (section 3)
- [ ] Final question list and the harassment / legal-duty wording (sections 3 and 4)
- [ ] Mapping from real job titles to the seven role families (section 5)
- [ ] Retention rule, correction approver and results audience (section 7)
- [ ] Confirm that a minimum cohort of 5 fits the current headcount, or choose a coarser cadence (section 3, item 3)
