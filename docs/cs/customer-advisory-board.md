# Customer Advisory Board (CAB): operating template

Status: template · Owner: `TODO(owner)` · Legal wording: `TODO(counsel)` · Facts to confirm: `TODO(owner)`
This page is the one-page operating view. The detail lives in the existing kit, which this page links to and does not copy:
[README](../customer-advisory/README.md) · [charter](../customer-advisory/charter.md) · [selection criteria](../customer-advisory/selection-criteria.md) · [meeting cadence](../customer-advisory/meeting-cadence.md) · [agenda](../customer-advisory/agenda-template.md) · [feedback log](../customer-advisory/feedback-to-roadmap-log-template.md) · [conflict rules](../customer-advisory/conflict-of-interest-rules.md). Related: [at-risk playbook](../customer-success/at-risk.md).

Values in `<...>` are blanks. Where this page and the kit differ, the kit wins; fix this page.

## 1. Charter (summary)

| Item | Setting |
|---|---|
| Purpose | Structured, candid input from home-service operators. The board advises; Vireek decides. |
| Size and term | `<8–12>` member companies, `<12>`-month term, renewable once, staggered seats |
| Not included | Governance, voting, equity, guaranteed features, discounts or priority support. Any benefit is a separate written agreement `TODO(counsel)` |
| Roles | Executive sponsor `<role>`, facilitator `<role>`, product lead `<role>`, note-taker `<role>`, log owner `<role>` |
| Naming | Membership is not consent to be named or quoted. Public use needs separate written, dated consent `TODO(counsel)` |

## 2. Selection criteria (summary)

- Eligible: paying customer for at least `<6>` months, in good standing, decision authority, uses at least `<2>` core areas, will sign the confidentiality terms and the conflict disclosure.
- Scored 0–3 with written evidence on: candor, representativeness, usage depth, availability, peer standing, strategic insight. Two reviewers score independently.
- Balanced across trade, size band, region and tenure, with at least one critical-but-fair account. No segment above `<40>`% of seats.
- Excluded: accounts in a dispute (case by case), competitors' staff and advisers, Vireek staff and relatives, anyone asking for membership in exchange for a concession.
- Scoring must be job-related and must not use protected characteristics `TODO(counsel)`.

## 3. Cadence

| Event | Frequency | Length |
|---|---|---|
| Full session | Quarterly | 90 min |
| Working group | As needed, at most monthly | 45 min |
| Async pulse | Between sessions | 5 min |
| Annual review | Yearly | 60 min |

Session timeline: pre-read out at T–10 days, Vireek deadline T–5, notes to members T+2, log complete T+5, decisions recorded T+`<30>`. Full detail in the cadence doc.

## 4. NDA and confidentiality

No legal text is drafted here. Counsel writes the agreement; this is the checklist of what it must cover, taken from the charter and conflict rules.

| Topic | Question for counsel | Status |
|---|---|---|
| Scope | What counts as confidential: unreleased roadmap, prototypes, pricing concepts, other members' discussion | `TODO(counsel)` |
| Direction | One-way (Vireek to member) or mutual, since members share business data | `TODO(counsel)` |
| Term and survival | Length of the obligation and what survives membership | `TODO(counsel)` |
| Exceptions | Public information, independent development, legal compulsion | `TODO(counsel)` |
| Feedback and ideas | Rights in feedback; no obligation to credit or pay unless agreed in writing | `TODO(counsel)` |
| Roadmap statements | Non-binding wording so no item reads as a commitment | `TODO(counsel)` |
| Antitrust | Handling of members who compete locally; no pricing, customer-list or margin discussion | `TODO(counsel)` |
| Recording | Consent, storage and retention of any recording | `TODO(counsel)` |
| Personal data | Notice and basis for holding member contact details | `TODO(counsel)` |
| Signature record | Where signed copies are kept and who can see them | `TODO(owner)` |

Operating rules: use non-production environments and no real customer data in demos; one member's data or feedback is never shared with another without that member's consent.

## 5. Feedback to roadmap loop

Every item goes through the same steps. Columns, rules and the example row are in the [feedback log template](../customer-advisory/feedback-to-roadmap-log-template.md).

| Step | Who | Deadline | Output |
|---|---|---|---|
| 1. Capture | Note-taker | Session end | Raw items, marked verbatim or paraphrase |
| 2. Log | Log owner | T+5 days | One row per item, ID `CAB-<YYYY>-<NNN>` |
| 3. Corroborate | Product with support | Before decision | Other members, tickets or usage data that agree or disagree |
| 4. Size | Engineering | Before decision | Effort as S/M/L or "unknown", never guessed by product alone |
| 5. Decide | Executive sponsor | `<30>` days | Accepted, planned, parked, declined, already exists or needs research, each with a reason |
| 6. Tell | Product lead | At decision | Member told, date and channel recorded |
| 7. Close | Product lead | Next session | "You said / we did" from the log only; shipped or not shipped, with link |

Items with no decision after `<60>` days go to the executive sponsor. A decision is not a delivery date.

## 6. Staff table: members

Internal working copy. **Keep real names, companies and contact details out of git.** Hold the live roster in an access-controlled place `TODO(owner)` and keep this repository copy blank.

| Seat | Member company | Representative (role) | Trade | Size band | Region | Start | End | Conflict disclosure on file (Y/N, date) | NDA on file (Y/N, date) | Attendance (sessions attended / held) | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | `<company>` | `<role>` | `<trade>` | `<band>` | `<region>` | `<date>` | `<date>` | `<Y/N, date>` | `<Y/N, date>` | `<n / n>` | |
| 2 | `<company>` | `<role>` | `<trade>` | `<band>` | `<region>` | `<date>` | `<date>` | `<Y/N, date>` | `<Y/N, date>` | `<n / n>` | |
| 3 | `<company>` | `<role>` | `<trade>` | `<band>` | `<region>` | `<date>` | `<date>` | `<Y/N, date>` | `<Y/N, date>` | `<n / n>` | |

Add a row per seat. Vireek-side roles (sponsor, facilitator, log owner) are listed in §1 by role, not here.

## 7. Staff table: meeting outcomes

One row per session or working group. Counts come from the feedback log, not from memory.

| Date | Type | Themes | Attendance (n / seats) | Quorum met (Y/N) | Items logged | Decided on time | Open past `<60>` days | Roadmap decisions changed (log IDs) | "You said / we did" sent (date) | Recording (Y/N, consent noted) | Next session |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `<date>` | `<full / working group / pulse>` | `<themes>` | `<n / n>` | `<Y/N>` | `<n>` | `<n>` | `<n>` | `<CAB-YYYY-NNN, ...>` | `<date>` | `<Y/N>` | `<date>` |
| `<date>` | `<type>` | `<themes>` | `<n / n>` | `<Y/N>` | `<n>` | `<n>` | `<n>` | `<IDs>` | `<date>` | `<Y/N>` | `<date>` |

Quorum is `<half>` of members. Two missed sessions in a row triggers a check-in, not removal.

## 8. Success measures

Set before launch, review at 6 and 12 months: share of items decided on time, roadmap decisions changed (counted from the log), attendance, member-reported usefulness. No targets are set here `TODO(owner)`.

## 9. What the owner must supply

1. Names for each role in §1 and where the live roster is held.
2. Final values for every `<...>` blank, replacing the proposals in the kit.
3. Counsel's NDA, conflict-of-interest and data-handling text (§4).
4. A decision on whether any member compensation is offered; the default is none.
