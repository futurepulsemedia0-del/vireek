# Partner MDF / co-op marketing funds

Status: template + tooling. Nothing here was run against a live database. Fill every `TODO(owner)` / `TODO(counsel)` before any partner is told this programme exists.
Tooling: `supabase/migrations/20290312000101_mdf_requests.sql`, `src/lib/mdf.ts`, `/staff/mdf`.

## 1. What it is
MDF (market development funds) / co-op: Vireek reimburses an approved share of a partner's marketing cost for an activity that promotes Vireek, **after** the partner proves it happened. Vireek never advances money; the database only records the decision, and payment happens outside Vireek (bank / finance process).
Not a commission. Commissions stay in `partner_commission_ledger`; MDF never touches it.

## 2. Eligibility (all must hold) — TODO(owner) confirm each line
| Rule | Enforced by | Value |
| --- | --- | --- |
| Partner is `approved` (not pending, rejected, suspended) | Database | fixed |
| Request is submitted by the partner owner (`partners.user_id`), not a member | Database | fixed |
| Signed partner agreement in force | Staff review (not enforced) | TODO(owner): required? yes/no |
| Partner tier allowed (`affiliate` / `agency`) | Staff review (not enforced) | TODO(owner) |
| Minimum time as an approved partner before first request | Staff review | TODO(owner) days |
| Activity types allowed | Database list: webinar, event, content, paid_media, co_marketing, other | TODO(owner) remove any you will not fund |
| Request is submitted **before** the activity starts (no retroactive funding) | Database (start date cannot be in the past) | TODO(owner) confirm |
| Open (unresolved) requests per partner | Database (`mdf_max_open_requests()`, proposed default 10, unvalidated) | TODO(owner) |
| Prohibited claims, channels and audiences | Staff review | TODO(owner) / TODO(counsel) |
| Brand and trademark use rules | Partner agreement | TODO(counsel) |

## 3. Budget — TODO(owner)
Calendar quarters in UTC (assumption: change the period rule if the fiscal year differs — TODO(owner)).
| Item | Value |
| --- | --- |
| Programme budget per quarter | TODO(owner) — set in `/staff/mdf`; **approvals are refused until a budget exists for the quarter** |
| Per-request cap | TODO(owner) — optional, set with the quarter budget |
| Vireek share of cost (e.g. 50 %) | TODO(owner) — applied by staff when choosing the approved amount; the database only enforces `approved ≤ requested ≤ estimated cost` |
| Per-partner cap per quarter | TODO(owner) — not enforced by the database; staff check the partner's total in the report |
Committed budget = approved amounts of live requests (approved, proof submitted, proof rejected) + verified amounts of verified/reimbursed ones. Rejected, withdrawn and cancelled requests release their amount.

## 4. Request → payment flow
`submitted → approved → proof_submitted → verified → reimbursed` (side exits: rejected, withdrawn, cancelled, proof_rejected → resubmit).
1. Partner submits: activity, title, description, planned dates, estimated cost, amount requested.
2. Staff approve (amount ≤ requested, within the quarter budget and cap) or reject (note required). Approver can never be the submitter.
3. Partner runs the activity, then submits proof (section 5).
4. Staff verify (amount ≤ approved and ≤ actual cost) or reject the proof with a note.
5. Finance pays outside Vireek; staff record the payment reference → `reimbursed`.
Every transition is written to `mdf_events` (append-only) and to `audit_log`.

## 5. Proof of performance — TODO(owner) confirm the list
Required in the system: a summary (≥ 20 characters), actual cost, and at least one https link to evidence.
Typical evidence by type — TODO(owner) make mandatory per type:
- webinar / event: registration + attendance export, recording or agenda link, photos
- content: published URL, publish date
- paid_media: platform spend report showing dates and amount, final creative
- co_marketing: both parties' live URLs
Invoices or receipts for the actual cost: stored by the partner; staff may ask to see them. Do not upload personal data of attendees — keep aggregate counts only.
Retention period for evidence and records — TODO(counsel).

## 6. Reporting
`/staff/mdf` shows, per quarter: budget, committed, remaining, counts and amounts by status, and totals per partner.
Cadence and audience of the programme report (finance, leadership) — TODO(owner). Do not publish results (leads, revenue) as marketing claims unless they come from `partner_referrals` data.

## 7. Legal — TODO(counsel)
- MDF terms (reimbursement conditions, clawback if proof is false, audit rights, anti-bribery / sanctions / tax forms) belong in the partner agreement; this file is not a contract.
- Disclosure rules for partner marketing (endorsement, advertising law by region).
- Tax treatment and any forms required before payment.

## 8. Owner checklist before launch
1. Fill every TODO above; decide the quarter budget.
2. Run the migration; set the first budget in `/staff/mdf`.
3. Decide how partners submit (RPC `partner_submit_mdf_request` exists; a partner screen is not built).
4. Counsel reviews section 7 and the partner agreement.
