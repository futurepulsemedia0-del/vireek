# User research programme

Owner: `TODO(owner)` · Status: **template — no research has been run, no participant recruited** · Last reviewed: `TODO(owner)`

How Vireek runs continuous research with customers and records what it learns. It sits on top of the technician field-usability study in this folder and does not replace it:

| Need | Use |
|---|---|
| Rules for ethics, safety, consent, analysis | [RESEARCH_PROTOCOL.md](RESEARCH_PROTOCOL.md) (applies to every study) |
| Consent wording for a session | [CONSENT_FORM_TEMPLATE.md](CONSENT_FORM_TEMPLATE.md) — `[COUNSEL]` review required before first use |
| Session notes and finding write-ups for one study round | [FINDINGS_REPOSITORY_TEMPLATE.md](FINDINGS_REPOSITORY_TEMPLATE.md) |
| Cross-study, searchable insights (this page, §5) | table `research_insights` |
| Who we may invite | table `research_recruit_consents` + `staff_list_research_recruitable()` (this page, §3); screen: `/staff/research`, tab “Recruiting consent” |
| Design-partner feedback | [../product/design-partners.md](../product/design-partners.md) |

Migrations: `supabase/migrations/20290312000102_research_insights.sql` and `20290312000103_research_consents_staff_list.sql` (the staff consent list). Screen: `src/pages/admin/ResearchInsightsPage.tsx`; logic in `src/lib/researchInsights.ts`. DB tests: `supabase/tests/database/research_insights.test.sql`. Static guard: `scripts/product/user-research-program.test.mjs`. `TODO(owner)` = a decision we have not made; `TODO(counsel)` = legal review needed. Do not replace either with a guess.

## 1. Goals and questions

Programme goal: `TODO(owner)`. Keep a short list of open questions, each tied to a decision it will inform:

| Question | Decision it informs | Method | Owner |
|---|---|---|---|
| `TODO(owner)` | | | |

No question, no session. A study without a decision to inform is not scheduled.

## 2. Cadence

Fill in; nothing below is a commitment until the owner does.

| Activity | Frequency | Size | Who runs it |
|---|---|---|---|
| Customer interviews (discovery) | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |
| Usability sessions | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |
| Design-partner feedback calls | per partner cadence | | `TODO(owner)` |
| Insight review / triage | `TODO(owner)` | all `new` insights | research lead |
| Quarterly summary to product | `TODO(owner)` | | research lead |

Contact limit per account (to avoid over-asking): `TODO(owner)`. Use `last_contacted_on` on the consent record to enforce it; the recruiting list is already sorted least-recently-contacted first.

## 3. Recruiting from accounts with consent

Two separate consents. Both are needed; neither replaces the other.

1. **Account consent** — the account owner agreed that Vireek may contact the account for research. Stored in `research_recruit_consents` (one row per account: `requested`, `granted`, `declined`, `revoked`; `scope` = any of `interview`, `usability_session`, `survey`; `evidence` = where the agreement lives, never its content).
2. **Participant consent** — each person agrees, per session, using the approved form. Kept **outside** the repository in the restricted store named in the protocol §6.

Process:

1. Ask the account owner. Wording and the channel for asking: `TODO(counsel)`. Do not ask inside a support conversation about something else. Record `requested`.
2. On a yes, set `granted`, the scope, and `evidence` (for example a ticket or message reference) — the database refuses `granted` without both. Timestamps and the recorder are set by the server.
3. To find people: open “Who to invite next” in the Recruiting tab, or run `select * from staff_list_research_recruitable('interview');` (scope is `interview`, `usability_session` or `survey`). It lists only accounts with a current grant for that scope.
4. Invite. Update `last_contacted_on`. Say plainly what the session is, how long, what is recorded, what the compensation is (`TODO(owner)` / `TODO(counsel)`), and that declining has no effect on service or price.
5. If the technician or employee is a customer's staff member, they agree on their own. The employer never learns what an individual said or did (protocol §6). Never recruit someone through their manager's instruction.
6. On a decline or withdrawal: set `declined` / `revoked`. The account drops off the list immediately. Delete that person's insights on request (see §5); the audit row keeps only that something was deleted.

Exclusions: Vireek staff and their reporting line; accounts in an open billing, legal or support dispute `TODO(owner)`; anyone who declined. Minors are never recruited. `TODO(counsel)`: rules for recruiting in each country we operate in, and for recording.

Design-partner accounts are recruited under their own agreement; still log their sessions here so insights stay in one place.

## 4. Interview guide (discovery, 45–60 min)

A starting skeleton. Adapt per study; keep the questions about **past behaviour**, not opinions about ideas.

**Before:** consent confirmed and recorded outside the repo; recording only with a separate opt-in; test or staged data only; two people (facilitator, note-taker); no sales or support agenda in the room.

**1. Opening (3 min)** — Who we are, why we are talking, that there are no right answers, that we are testing the product and not them, that they can stop or skip any question and withdraw later. Ask permission to start recording (if opted in).

**2. Context (5 min)** — Role, trade, team size, how long in the business. Keep it light; collect only the bands the protocol allows.

**3. Last time (15 min)** — "Tell me about the last time you [did the job this study is about]." Then walk it through: what triggered it, what you used, who was involved, what went wrong, what you did next. Follow the story, not the list.
Probes: "What happened next?" · "How did you do that?" · "Can you show me?" · "What did you do before we had this?" · "How often does that happen?"

**4. Workarounds and costs (10 min)** — Paper, texting, memory, spreadsheets. "What does it cost you when that goes wrong?" Let silence work.

**5. Reaction to something concrete (10 min, optional)** — Show a prototype or the real screen on a staged job. Ask them to do a task, then "What did you expect to happen?" Do not explain it first. Do not defend it.

**6. Wrap-up (5 min)** — "Is there anything I should have asked?" · "Who else should we hear from?" (never ask for contact details of others) · thank them, repeat how the data is used and how to withdraw. Compensation: `TODO(owner)`.

**Rules for the facilitator**
- Ask open, neutral, one question at a time. Not "Would you use…?", "Don't you think…?", "Is it easy?"
- Do not lead, rescue or explain. If they struggle, note it; stop only for safety or distress.
- Record facts and verbatims separately from interpretation.
- Never promise features, dates, prices or fixes.
- Stop if the participant is distracted from a real hazard (protocol §5).

## 5. Repository of insights

Within 24 hours of a session, enter what was learned as rows in `research_insights` using the staff screen at `/staff/research` (tab “Insights”). The form blocks what the database would refuse and warns about text that looks like a phone number or a self-introduction.

| Field | Rule |
|---|---|
| `kind` | `finding` = observed or heard in a session; `hypothesis` = from code, analytics or opinion. A hypothesis is not a finding until observed. |
| `title`, `summary` | Neutral, one idea per row. `evidence` = what happened, facts only. |
| `source_type`, `source_ref` | Where it came from, e.g. `usability_session` + the session id. **A finding must have a `source_ref`** (the database enforces it). |
| `evidence_type` | `observed`, `self_reported`, `video`, `instrumented`. |
| `observed_in` / `of_sessions` | Report honestly: "2 of 5", never a percentage as if it were the population. |
| `severity` | `S0`–`S3` as in the findings template. |
| `confidence` | `high` / `medium` / `low` as in the findings template. Self-reported evidence cannot be `high` (the database enforces it). |
| `quote`, `participant_ref`, `participant_consent_recorded` | Quote only with recorded consent (enforced). Participants are `P01`… never names. |
| `tags` | Lower-case slugs, up to 20. Reuse before inventing. Initial vocabulary: `TODO(owner)`. |
| `feature_areas` | Lower-case slugs, up to 10, for the product areas affected. Use the area names in `docs/ROUTES.md` / prioritisation; list: `TODO(owner)`. |
| `status`, `decision`, `decision_reason`, `owner_staff_id` | Triage: `new → triaged → planned → in_progress → shipped → verified` or `wont_fix`. `wont_do` needs a reason (enforced). |
| `hypothesis_outcome` | For hypotheses only: `untested`, `confirmed`, `refuted`, `unclear`. |

Searching:
```sql
select id, title, severity, confidence, status from research_insights where tags @> '{onboarding}' order by created_at desc;
select id, title from research_insights where feature_areas && '{dispatch,invoicing}' and status in ('new','triaged');
```

Handling data:
- **No names, emails, phone numbers, employers, customer names or addresses** in any field. A trigger rejects email-shaped text; it cannot catch the rest, so reviewers must. Raw notes, recordings and the consent key stay in the restricted store.
- The audit trail (`research_audit`) never copies free text.
- Access is staff only (RLS + RPC checks). Customers cannot see any of this, including their own consent record.
- Withdrawal: delete the participant's rows on request. Retention periods: `TODO(counsel)`.
- Insights that name a customer's individual staff member are never shared with that customer.

Reporting: each quarter, summarise sessions run, who (de-identified segments), top insights by severity and confidence, decisions, and **what we did not learn**. Format and audience: `TODO(owner)`.

## 6. What the owner must supply

- [ ] Programme goal, question list, cadence, contact limit (§1–2)
- [ ] Consent-request wording and channel; approved participant consent form (`TODO(counsel)`)
- [ ] Compensation policy (`TODO(owner)`, `TODO(counsel)` for tax/gift rules)
- [ ] Recruiting rules per country and for recording (`TODO(counsel)`)
- [ ] Retention periods and the restricted store for notes/consents/recordings (`TODO(counsel)`)
- [ ] Initial tag vocabulary and feature-area list
