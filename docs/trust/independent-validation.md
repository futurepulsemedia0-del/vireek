# Independent validation of the Proof Ledger and verification method

Owner: TODO(owner) · Counsel review: TODO(counsel) · Status: DRAFT, no auditor engaged · Last reviewed: TODO(owner)
Related: `docs/methodology/outcome-verification.md`, `docs/results-plan.md`, `docs/claims-register.json`, `src/lib/trust/claims.ts`.

Nothing here is a claim. Until a report exists and is published under section 5, public copy must say the method is **not independently audited**.

## 1. Scope

| Question | In scope | Out of scope (unless added in the engagement letter) |
|---|---|---|
| Is the ledger append-only and hash-chained as documented? | Yes: migration, triggers, verifier | Database host and cloud controls |
| Do the published rules (`rp-rules-v1`) match the code that qualifies jobs? | Yes: `qualification.ts` against the methodology paper | Fairness of the rule thresholds |
| Is a sample of charges supported by evidence? | Yes: sample defined by the auditor | Whether work was done well |
| Are known biases and limits stated accurately? | Yes | Customer ROI claims (`docs/proof/roi-method.md`) |
| Does de-identification hold? | Yes: re-identification attempt on the package | Other products and data sets |

Period and sample size: TODO(owner). Engagement type (agreed-upon procedures, assurance, or technical review): TODO(counsel). Do not call the result an "audit" or "certification" unless the engagement type and the auditor's own report say so.

## 2. Auditor selection criteria

Score each candidate against these. Record the scoring in the engagement file.

1. **Independence.** No ownership, no paid work on building or operating the Results Plan, no success fee, no revenue tied to the outcome. Disclosure of any other relationship with Vireek is required in writing. Threshold for a "pass": TODO(counsel).
2. **Competence.** Demonstrated work on append-only or cryptographic ledgers and on database access control. Named people, not just a firm.
3. **Method.** Written procedures, evidence retention, a sampling approach they can explain.
4. **Right to publish.** The auditor agrees the report may be published unedited, including adverse findings (section 5).
5. **Confidentiality and data handling.** Willing to sign terms covering the data in section 3 and to work from the de-identified package unless a supervised reveal is agreed.
6. **Conflicts of interest check.** Not a competitor, not a vendor in `docs/compliance/subprocessor-reconciliation.md` without an extra independence review.
7. **Cost and timeline.** Quoted fee: TODO(owner). Not a selection criterion above the first five.

Selected firm: TODO(owner). Date and decision record: TODO(owner).

## 3. Dataset sharing

- **Default is the de-identified evidence package.** It is created by the account owner in the Results Plan page (`results-plan-auditor-export`). One account per package.
- **Customer consent.** Vireek does not export a customer's ledger on its own. The account owner makes the export and names the recipient. Any use of Vireek-held data across customers needs a separate decision. TODO(counsel)
- **What is in the package.** Event type, rule version, minute-precision time, keyed pseudonyms for jobs, calls, charges and confirmations, billing levels, amounts, reason codes, chain hashes. Allowlist only.
- **What is not.** Names, phone numbers, addresses, email, free text, transcript text or fingerprints, recording links, internal tenant and idempotency identifiers.
- **Pseudonyms** change on every export and cannot be reversed by the auditor. Vireek can recompute the mapping for one export from its server secret to answer a named sample request (a supervised reveal). Whether and how a reveal is allowed: TODO(counsel).
- **Re-identification risk remains.** Minute timestamps, amounts and job types can single out an event for someone who already knows it. Rare job types are folded into `other` below a threshold (`K_MIN`, currently 5, TODO(owner) to confirm).
- **Transfer and retention.** Channel: TODO(owner). The auditor deletes the package at the end of the engagement and confirms in writing. Retention period: TODO(counsel). The auditor must not combine the package with other data to identify people.
- **Audit trail.** Every export is recorded in `proof_export_audit` (who, when, recipient, range, package hash). Check it before and after the engagement.

## 4. What the package lets an auditor check, and what it does not

Checkable offline with `node scripts/trust/verify-evidence-package.mjs <file>`: the rows are unchanged since export, sequence numbers have no gaps, each row links to the previous one by hash, and the head hash matches the manifest.

Not checkable from the package: the ledger hashes themselves. Each hash covers the original evidence, which is removed. The manifest carries Vireek's own statement that the full chain verified at export time. To close this gap the auditor needs one of: supervised read access to the original chain with Vireek's `proof_ledger_verify` run in front of them, or a published head hash anchored outside Vireek (not built; TODO(owner)). Be explicit about which was used in the report.

## 5. Report publishing rules

1. The auditor's report is published in full and unedited at a stable address, with the auditor's name, date, scope, procedures and period.
2. Adverse findings are published. Vireek may add a dated response beside the report, never inside it.
3. Nothing may be described as "independently audited", "verified by", or "certified" before publication, and never beyond the scope in section 1. Public wording is checked against `src/lib/trust/claims.ts`; add or change a claim there, with evidence and a review date, in the same change as the publication.
4. The methodology paper version in force during the engagement is named in the report and linked from the version history.
5. Each later change to the ledger design or the rules that the report relied on is recorded in the methodology version history, and the report is labelled as covering the earlier version.
6. If a finding shows customers were over-charged, the owner decides on credits and notice. TODO(owner) TODO(counsel)
7. The report is marked as expired or superseded after TODO(owner) months or after a material change, whichever comes first.

## 6. Operating the export (for the account owner)

1. Open Results Plan, then "Evidence package for an auditor". Name the recipient and purpose, then export.
2. Send the file through the agreed channel. Keep the file name; it contains the export id.
3. Tell the auditor to run the verifier and compare `rows_sha256` and `head_hash` with the values Vireek gives on request (from `proof_export_audit`).

## 7. Setup required before the export works

- Set the secret `PROOF_EXPORT_PSEUDONYM_SECRET` (at least 32 random characters; keep it out of the repository and out of logs). Without it the function returns 503 by design.
- Apply `20290312000000_proof_export_audit.sql` and deploy `results-plan-auditor-export`.
- Rotating the secret makes earlier exports impossible to re-map. Record this before rotating.

## 8. Open decisions

| # | Decision | Owner |
|---|---|---|
| 1 | Engagement type and who may name the report | TODO(counsel) |
| 2 | `K_MIN` and timestamp precision | TODO(owner) |
| 3 | Supervised reveal: allowed or not, and the procedure | TODO(counsel) |
| 4 | External anchor for the head hash | TODO(owner) |
| 5 | Retention and deletion terms for the auditor | TODO(counsel) |
| 6 | Whether staff may export on a customer's written request | TODO(owner) |
