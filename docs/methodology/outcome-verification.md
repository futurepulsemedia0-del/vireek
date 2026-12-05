---
title: How Vireek verifies a booked job
version: 0.1.0
status: DRAFT
rule_version: rp-rules-v1
effective_from: TODO(owner)
owner: TODO(owner)
reviewed_by_counsel: TODO(counsel)
---

# How Vireek verifies a booked job

This paper describes how the Results Plan decides that a booking is a verified job, what evidence is kept, how the Proof Ledger is built, and where the method is weak. It is written from the code that runs the plan, not from marketing copy. When the code and this paper disagree, the code is what happened and this paper is wrong.

Status: DRAFT. The Results Plan has not been run end to end in production (`docs/results-plan.md`), and the numeric windows below are unapproved placeholders. Nothing here is an audit result or a performance claim.

## 1. Definitions

**Verified job.** A booking that Sarah handled as first contact and that passes every rule in section 2 under the rule version in force when it was verified. Only a verified job can create a charge.

**Rule version.** A published, named definition (`results_plan_rule_versions`). The current draft is `rp-rules-v1`. It is unpublished until the owner approves it. A job is judged by the version recorded on its ledger entries.

**Verification level.** The furthest milestone the evidence shows, in this order: Booked, Confirmed, Completed, Paid. The level is read from recorded timestamps, not from a status label alone.

**Billing level.** The level at which a job becomes billable on the account's plan. Draft default: Completed.

**Confirmed fallback.** An optional per-plan rule. If billing is at Completed or Paid, a job that was confirmed, never cancelled, and never marked complete becomes billable at Confirmed after a waiting period. Such a charge is labelled `via_fallback`. Off unless the plan enables it.

**Rejection.** A deterministic "no": duplicate, existing open job, rework, owner-created, internal test. It is written once to the ledger and not re-evaluated.

**Void.** A cancellation inside the cancellation window after the billing event. The charge is voided, or credited if it was already posted.

## 2. The rules (rp-rules-v1, draft)

A job is billable only if all of these hold. The numbers are placeholders until approved.

| # | Rule | Draft value |
|---|---|---|
| 1 | Sarah handled the first meaningful contact. Today only voice calls count. | n/a |
| 2 | No open job for the same customer or address within the existing-work window. | 30 days |
| 3 | Not spam, wrong number, duplicate, rework or callback, internal test, or created by the owner or imported from a CRM. | Duplicate window 24 hours |
| 4 | The job reached the billing level on the plan. | Completed |
| 5 | Not cancelled before the billing event, and not cancelled within the cancellation window after it. | 72 hours |
| 6 | Timestamps are valid, and the job was not cancelled before it shows completion or payment (otherwise it goes to human review, never to billing). | n/a |

Two jobs are the same party if they share a customer key or a normalised address of at least six characters. Duplicate means an earlier, non-cancelled job for the same party inside the duplicate window. Existing work means an earlier scheduled, en-route or in-progress job for the same party inside the existing-work window.

## 3. Evidence types

| Evidence | Source | What the ledger keeps |
|---|---|---|
| First contact | Call linked to the job | Call reference, call time, channel, a flag that a recording exists, a SHA-256 of the first 280 characters of the transcript. Not the text. |
| Booking | Job record | Job creation time, normalised job type |
| Confirmation | Job milestone (customer confirmation, technician en route or arrived, job started) | Timestamp |
| Customer arrival reply | Optional SMS "did the business arrive", sent only through the compliant SMS path | Answer (yes or no), time asked, channel. The phone number is not stored in the ledger. |
| Completion and payment | Closed in Vireek or the connected CRM; invoice status | Timestamps |
| Charge | Pricing function | Charge id, amount, list price, which limit bound it, terms id, currency |
| Dispute | Owner opens within 14 days | Dispute opened and resolved entries |

Live evidence (the transcript, the recording link) stays in the operational tables under row-level security. It is deliberately not copied into the immutable ledger, because immutable storage must not hold personal data.

## 4. Ledger design

- One hash chain per account in `proof_ledger`.
- Each entry stores `seq`, `prev_hash`, `hash`, event type, rule version, evidence JSON and creation time. The first entry's `prev_hash` is 64 zeros.
- `hash` is SHA-256 over the previous hash, sequence, job id, event type, idempotency key, rule version, evidence text and the UTC creation time to the microsecond, joined with `|`. The server computes it in a trigger; callers cannot supply it.
- A per-account advisory lock serialises writers, so `seq` and `prev_hash` cannot fork.
- `UNIQUE (user_id, idempotency_key)` makes redelivery a silent no-op.
- UPDATE, DELETE and TRUNCATE are blocked by triggers. The one allowed delete is the cascade when an account is erased.
- Account owners can read only their own rows. Writes are service-role only.
- `proof_ledger_verify` recomputes the whole chain and returns the first broken sequence number. An owner can run it from the Results Plan page.
- Event types: qualified, confirmed, completed, paid, voided, charge_posted, credited, disputed, dispute_resolved, rejected, customer_confirmed, customer_denied.

What this gives: tamper evidence for entries after they were written, within one account, and an ordered, gap-free record. What it does not give is covered in section 5.

## 5. Limits

1. **The operator holds the chain.** Vireek writes the ledger and runs the verifier. A party with database superuser rights could rewrite the chain and recompute it. No external anchor (a published head hash or a third-party timestamp) exists today. TODO(owner): decide whether to add one.
2. **Verification starts at the job record.** The ledger proves what was recorded, not that the underlying call, visit or payment really happened. Completion and payment marks come from the owner's own systems.
3. **Voice calls only.** Jobs that first reached the business by text or chat cannot be verified until those channels are wired in.
4. **No CRM job reference yet.** The CRM job id in the evidence is empty until the CRM sync exposes a stable external id.
5. **History gaps.** Jobs created before the milestone columns existed have no milestone history. Only jobs created after opt-in are ever billed.
6. **Not independently audited.** No third party has reviewed this method or the ledger. See `docs/trust/independent-validation.md` for the plan.
7. **Not yet run end to end.** The plan has been built and has unit tests, but has not been operated in production.

## 6. Known biases

- **Under-marking.** If an owner never marks completion, jobs stay below the billing level and are not charged. This favours the owner; the fallback and the completion-drop monitor exist to catch it.
- **Over-marking.** Marking jobs complete that were not done raises charges. The customer arrival reply and the dispute path are the checks.
- **Relabelling.** Re-labelling jobs as spam, test or rework to avoid charges is watched through flags (completion-marking drop, relabel after charge, qualification spike) and reviewed by people. Labels an owner adds do not change billing on their own.
- **Identity matching.** Duplicate and existing-work checks depend on customer keys and addresses. Typos and shared addresses (apartment blocks, commercial sites) cause false matches in both directions.
- **Window cut-offs.** A fixed window treats a booking 29 days after an open job differently from one 31 days after. Any cut-off has this edge effect.
- **Benefit of the doubt.** When evidence is incomplete the decision goes to the owner. This is intentional and lowers charges in doubtful cases.
- **Reviewer judgement.** Disputes that are not decided by the rules are decided by a person at Vireek, who is not independent of Vireek.

## 7. How a charge is disputed

The owner opens a dispute from the job within 14 days. If the stored evidence cannot support the charge at the level it was billed, it is credited automatically. Otherwise a reviewer decides, and the decision is written to the ledger.

## 8. Version history

| Version | Date | Change |
|---|---|---|
| 0.1.0 | 2026-11-25 | First assembly from the verification page, Results Plan code and Proof Ledger migrations. Draft, not approved. |

## 9. Sources in the repository

- `src/pages/HowWeVerifyPage.tsx` (public rules page)
- `supabase/functions/_shared/results-plan/qualification.ts` (rules)
- `supabase/functions/results-plan-ingest/index.ts` (evidence written)
- `supabase/migrations/20280402000000_results_plan_proof_ledger.sql` (ledger, hashing, verification)
- `docs/results-plan.md` (runbook, limitations)
- `docs/proof/roi-method.md` (the separate customer ROI method)
