# Board and advisors: options, triggers, charter template

> **Status: decision aid and fill-in template. Not approved. Not legal advice.**
> This document does **not** state that Vireek has a board, an advisory board, an audit committee or any
> advisor today. Current state is recorded in section 2 and is blank until the owner fills it.
> `TODO(owner)` = a fact or decision only the owner can supply. `TODO(counsel)` = a lawyer must decide.
> (They correspond to **[OWNER]** and **[COUNSEL]** in older docs in this repository.)
> No fee, equity amount, quorum, voting threshold, name or date is proposed here.

## 1. What already exists (verified in the repository snapshot)

The snapshot may differ from the live repository `TODO(owner): re-check on the working tree`.

| Item | Path | What it is, and what it is not |
|---|---|---|
| Public Leadership page | `src/pages/LeadershipPage.tsx` | `ADVISORS` is an empty array and the page shows an honest "no formal advisors yet" state. It must stay empty until section 7 is satisfied |
| Customer Advisory Board kit | `docs/customer-advisory/` (charter, selection, cadence, conflicts) | Customers advising on product. Explicitly holds no governance, equity or voting rights. **Not** a company board or advisory board; do not merge the two |
| Monthly board pack template and generator | `docs/finance/board-pack-template.md`, `npm run report:board-pack` | Works with or without a board: the reader can be the owner, an investor or an advisor. Excludes cash, burn, runway, headcount and cap table by design |
| Ethics and concerns channel (draft) | `docs/compliance/ethics-channel.md` | Needs an external contact for concerns about the owner(s); an advisor or director is one candidate (its section 3) |
| Internal audit program (draft) | `docs/compliance/internal-audit-program.md` | Needs management approval, a program owner and independence from control owners (its section 1). An audit committee is one way to supply that |
| SOC 2 readiness | `docs/compliance/SOC2_READINESS.md` | Lists "board/management oversight record" as a governance gap (CC1) |
| Insurance program | `docs/compliance/insurance-program.md` | D&O cover is "not assessed"; it depends on entity structure |
| Entity restructure | `docs/brand/RESTRUCTURE_RUNBOOK.md` | A holding-company change would alter who can sit on a board and what it governs |
| Decision records | `docs/adr/TEMPLATE.md` | Where the chosen option should be recorded |
| Area owners | `docs/OWNERS.md` | All owners currently `TBD` |

Not found in the repository: any record of a board, advisor agreement, shareholder agreement, investor
rights or governance resolution. Their absence here proves nothing about whether they exist elsewhere.

## 2. Current state (owner fills; leave blank rather than guess)

| Question | Answer |
|---|---|
| Legal entity and jurisdiction | `TODO(owner)` |
| Who legally controls the company (owners, shareholders) | `TODO(owner)` |
| Does a board of directors or equivalent body exist by law or by agreement? | `TODO(owner)` / `TODO(counsel)` |
| Any outside investor, lender or customer with a board seat, observer seat or consent rights? | `TODO(owner)` |
| Any person with an advisor agreement (signed, dated)? | `TODO(owner)` |
| Who currently challenges the owner's decisions, and how often? | `TODO(owner)` |
| Option chosen from section 3 | `TODO(owner)` |
| Decision date, record location (ADR link) | `TODO(owner)` |

## 3. Options

| | A. None (owner decides alone) | B. Advisory board | C. Formal board | D. Audit committee |
|---|---|---|---|---|
| What it is | No standing body. Outside input is ad hoc | People who give advice. No legal authority over the company | A body with legal duties and authority under the entity's governing law | A subset of a formal board (or an independent reviewer where no board exists) that oversees financial reporting, audit and controls |
| Can bind the company | n/a | No | Yes, within its legal powers | Only what the board delegates `TODO(counsel)` |
| Legal standing and duties of members | n/a | Contractual only, via an advisor agreement `TODO(counsel)` | Statutory and fiduciary duties; depends on jurisdiction `TODO(counsel)` | Same as board, plus any charter duties `TODO(counsel)` |
| Cost and time | None | `TODO(owner)` (compensation form, meeting time) | `TODO(owner)`, plus legal setup and possibly D&O cover (`docs/compliance/insurance-program.md`) | `TODO(owner)` |
| Main risk | Blind spots; single point of failure; weak answers to customer and auditor governance questions | Looks like governance without being governance; public listing risk (section 7) | Loss of control if composition is wrong; process overhead | Empty ceremony if no one independent exists |
| Fits when | Triggers in section 4 are all absent | Some triggers present, owner wants challenge and expertise without ceding control | Outside capital, legal obligation, or structural need for authority | Audit or assurance demands independent oversight, or financial reporting complexity justifies it |

Options are not a ladder. B can run alongside C. D normally sits inside C. A may be correct for a long time.

## 4. Triggers

A trigger is a **signal that the option should be reviewed**, not an automatic requirement. Numeric thresholds
are deliberately blank; the owner sets them, with counsel where law is involved.

| Signal | Points toward | How to know (source) | Threshold |
|---|---|---|---|
| Owner makes decisions where being wrong is costly and hard to reverse (pricing model, pivots, large spend) and has no regular outside challenge | B | Decision log (`docs/adr/`), pricing change ledger (`docs/pricing/pricing-changes.json`) | `TODO(owner)` |
| Missing expertise the team cannot hire yet (go-to-market, trades industry, finance, legal, security) | B | Skills gap list | `TODO(owner)` |
| Customer or auditor governance questionnaires ask for oversight evidence | B, then C or D | Security questionnaires; `SOC2_READINESS.md` CC1 | `TODO(owner)` |
| First outside investor, lender or strategic partner with a term sheet or rights request | C | Term sheet | `TODO(counsel)` |
| More than one owner, or an ownership change planned, with deadlock risk | C | Cap table (not in repository) | `TODO(counsel)` |
| Legal or contractual duty to have directors or committees | C, D | Governing law, constitutional documents | `TODO(counsel)` |
| Pursuing an independent attestation (SOC 2, ISO) or the internal audit program needs independent oversight | D (or external reviewer) | `internal-audit-program.md` section 1 | `TODO(owner)` |
| Concerns about the owner(s) cannot be raised without going through them | B or C member as external contact | `ethics-channel.md` section 3 | `TODO(owner)` |
| Financial reporting complexity (multiple currencies, revenue recognition judgments) | D | `docs/finance/revenue-recognition.md`, `fx-policy.md` | `TODO(owner)` |
| Acquisition, sale, or holding-company restructure being considered | C, plus counsel-led process | `docs/platform/18-ma-readiness.md`, `RESTRUCTURE_RUNBOOK.md` | `TODO(counsel)` |
| Headcount, revenue or customer count crossing a line the owner has chosen | Review all options | Board pack; HR records | `TODO(owner)` |

Review cadence for this table: `TODO(owner)` (suggest tying it to the annual management review in
`internal-audit-program.md` section 2).

## 5. Decision process

1. Fill section 2. 2. Mark which triggers in section 4 are present, with evidence. 3. If any are, get counsel's view on legal
form and duties `TODO(counsel)`. 4. Record the choice as an ADR from `docs/adr/TEMPLATE.md`, including "none" as a valid
outcome and the date of the next review. 5. Update `docs/OWNERS.md` and the governance gap in `docs/compliance/SOC2_READINESS.md` only
with what actually exists.

## 6. Charter template (advisory board; adapt for a formal board or committee with counsel)

Copy this section into a separate controlled document once an option is chosen. A formal board's charter and
any committee charter are governed by constitutional documents and law `TODO(counsel)`; do not use this
template as one.

```
Charter: <body name>                         Version: <n>   Approved: <date, by whom>   Next review: <date>

1. Purpose
   <One or two sentences: what advice or oversight this body provides to Vireek.>

2. Authority
   [ ] Advises only; decisions stay with <who>.
   [ ] Has authority over: <list>, as granted by <instrument> TODO(counsel)
   Not within remit: <for example operations, hiring below <level>, customer contracts>

3. Members
   Seats: <n>   Selection: <how candidates are identified and approved>
   Independence: <definition used>   TODO(counsel)
   Term: <length>, renewal: <rule>   Removal: <rule>   Observers: <allowed? who>

4. Meetings
   Cadence: <frequency>   Notice: <days>   Quorum: <rule> TODO(counsel)
   Decisions: <advice recorded / vote rule>   Minutes: <who writes, where kept, retention>

5. Information
   Standing pack: <monthly board pack generated by npm run report:board-pack, plus hand-supplied cash, burn, runway, headcount>
   Delivered <days> before each meeting. Members may request: <what, via whom>.

6. Confidentiality and data
   NDA or confidentiality clause: TODO(counsel)
   Customer personal data: not shared with members unless <rule>, TODO(counsel)
   Storage of papers: <system>   Access removed within <days> of leaving

7. Conflicts of interest
   Disclosure at joining and each meeting; recusal rule; register kept by <role>.
   Starting point: docs/customer-advisory/conflict-of-interest-rules.md (adapt; it was written for customers).

8. Compensation and expenses
   Form: <none / expenses / cash / equity / other> TODO(owner) TODO(counsel)
   Recorded in: <register>

9. Reporting concerns
   Members may use or act as the external route in docs/compliance/ethics-channel.md: <yes/no>

10. Public mention
    Members are listed publicly only per section 7 of docs/governance/board-and-advisors.md.

11. Review and ending
    Reviewed every <months>. Either side may end membership with <notice>; effect on any equity or fees TODO(counsel).
```

### Advisor agreement checklist (for counsel to turn into a contract)

Scope of services; time commitment; term and termination; confidentiality; IP assignment and
non-use of Vireek information; conflicts and competing roles; compensation and tax treatment;
independent-contractor status; indemnity or insurance position; publicity consent; governing law.
All of these are `TODO(counsel)`.

## 7. Public listing rule (Leadership page and claims)

- Add a person to `ADVISORS` in `src/pages/LeadershipPage.tsx` only when (a) a signed agreement exists, (b) the person gave
  written, dated consent to be named, with their title and photo, and (c) the title describes what they actually are.
- Do not describe a body as a "board", "audit committee" or "independent" in marketing, security answers or investor
  material unless it exists and meets the definition used in its charter. Claims follow `docs/compliance/claims-gate.md`
  and `src/lib/trust/claims.ts`.
- Customer Advisory Board membership is not consent to be named (see the notice in `docs/customer-advisory/README.md`).

## 8. What the owner must supply

1. Section 2 in full, including entity, ownership and any existing agreements.
2. The chosen option, the trigger thresholds, and the review date.
3. Counsel's view on legal form, duties, quorum, independence, compensation, and D&O cover.
4. Candidate names (never invented here) and their signed consent before any public mention.
5. Budget for time and compensation.

## 9. Open decisions

- Which option, and when to review (section 5).
- Whether an interim independent reviewer should serve the audit-oversight need before any committee exists.
- Whether the external contact required by `ethics-channel.md` will be a board or advisory member or a lawyer.
- Whether the monthly board pack is circulated to anyone outside the company, and under what terms `TODO(counsel)`.

## 10. Verification of this document

| Check | Command | Expected |
|---|---|---|
| Relative links resolve | `npm run docs:links` | `OK: ... no broken relative links` |
| No invented specifics | Search this file for digits other than section numbers and `<n>` placeholders | None are company facts |
