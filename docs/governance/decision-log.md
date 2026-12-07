# Decision log: when to write an entry

Owner: **TODO(owner): name the role that keeps this process.** Status: DRAFT. Nothing here is legal advice; anything marked **[COUNSEL]** needs review by qualified counsel.

## Two places, one rule

| Place | What it is | Use it for |
|---|---|---|
| `docs/adr/NNNN-*.md` | The reasoning, in git, reviewed in a pull request. Rules: [`docs/adr/README.md`](../adr/README.md). Checked by `npm run adr:check`. | Decisions that change architecture, a data flow, a public contract, a vendor or sub-processor. |
| Staff page **/staff/decision-log** (table `decision_log_entries`) | A searchable index with an owner, a status and a reversal date. Append-only. | Every decision worth finding again, including product, pricing, process and vendor choices that never need an ADR file. |

An entry can point at its ADR with the **ADR file path** field (for example `docs/adr/0003-decision-log-requires-evidence-links.md`). The page does not check that the file exists; run `npm run adr:check` for the ADR folder. If a decision has an ADR, the ADR holds the argument and the log entry holds the status. Do not paste the argument twice.

## When to write one

Write an entry when **any** of these is true:

- The choice is hard or slow to reverse (a vendor, a data model, a price, a commitment to customers).
- It crosses teams, or someone outside the room will have to live with it.
- It changes what we do with customer data, or adds a sub-processor **[COUNSEL]**.
- You expect the question "why did we do it this way?" in six months.
- You decided **not** to do something that a customer, a partner or a teammate asked for.

Do **not** write one for a bug fix, a copy change, or an experiment behind a flag that you can switch off the same day (use the flag documentation).

## How

1. Open **/staff/decision-log** and record the decision. Fill **title** (state the decision, not the topic), **context** (what is known and what is only assumed), **decision**, **alternatives considered** (include "do nothing"), **decider** (a role or a team), **decision date**, **status**.
2. Set a **reversal date** when you already know when you will look again. It is required when the status is *Reversed*. The list marks open decisions whose date has arrived.
3. If an ADR file exists, enter its path.
4. To change anything later, use **Edit as new version**. The earlier version stays visible in the history. Say in **what changed** why you changed it.

## Rules

- **Append-only.** Entries cannot be edited or deleted, by anyone, including service roles (database triggers enforce this). A mistake is corrected by a new version.
- **No personal data** in any field. It cannot be erased with normal tooling **[COUNSEL: decide how an erasure request would be handled for this table]**.
- **No invented facts.** Mark unchecked vendor or platform facts **[VERIFY]** and legal statements **[COUNSEL]**.
- **Status words** follow the ADR vocabulary (`proposed`, `accepted`, `rejected`, `superseded`, `deprecated`) plus `reversed`.
- The database trusts the page's role check (`profiles.is_staff`) and nothing else. Someone with direct SQL access as the table owner can still disable the triggers; that is outside this model.

## Verification status (this change)

See the change report. DB tests live in `supabase/tests/database/decision_log.test.sql`; page logic tests in `src/lib/decisionLog.test.ts`.
