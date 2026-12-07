# Data licensing policy

> **Status: DRAFT policy for the owner and counsel. Not legal advice, not a contract, not a compliance claim** (see `src/lib/trust/claims.ts`).
> `TODO(counsel)` = needs a lawyer before it is shown to a customer or partner. `TODO(owner)` = a decision only you can make. `[VERIFY]` = a deployed-state fact not checked here: this was written from a static read of the repository.
> This document sets the **rules**. The mechanism that enforces them already exists: `docs/data/monetization-ethics.md` (approval criteria and gate), `docs/data/cooperative.md` (contributor benefits), `docs/data/ownership-register.md` (what each table holds and who owns it).
> Customer-facing wording lives in the draft clauses: [`docs/state-of-calls/TOS_DPA_DRAFT_CLAUSES.md`](../state-of-calls/TOS_DPA_DRAFT_CLAUSES.md).

## 1. Principles

1. A tenant's data is used to **serve that tenant**. Any other use needs an opt-in that is specific, owner-given, off by default and revocable.
2. Vireek **does not sell personal data**. Not as records, not bundled, not "anonymised" without the disclosure controls in section 3.
3. Anything not listed as allowed in section 2 is **not allowed** until it is added here, with `TODO(counsel)` cleared.
4. Nothing is released outside the tenant boundary without a recorded, second-person approval (section 4).

## 2. Allowed and prohibited uses

| # | Use | Status | Condition |
|---|---|---|---|
| A | **Service delivery**: processing a tenant's data to run that tenant's account (calls, jobs, invoices, reminders, the tenant's own reports and benchmarks shown back to them) | Allowed | Processor role; sub-processors as listed in the DPA. `TODO(counsel)`: confirm sub-processor list and that internal quality/safety uses fit "service delivery". |
| B | **Opted-in aggregates**: counts, rates and cohort statistics derived from contributing tenants and released to subscribers, partners or the public | Allowed only with section 3 consent **and** section 4 approval | Aggregates only; cohort floor, no identifiers (criteria E2–E4 in `monetization-ethics.md`). |
| C | **Tenant-directed exports and sharing** (tenant export, BI exports, data-room links, financing-partner sharing) | Allowed | The tenant is both owner and recipient; outside the product-approval flow per `monetization-ethics.md` section 1. |
| D | **Sale or licence of personal data** (customers, callers, technicians, leads) to any third party | **Prohibited** | No exception through this document. A counsel-approved basis would be a new policy decision, not an approval under section 4 (`TODO(counsel)`). |
| E | Raw call audio, recordings or transcripts, or free text, released to any third party | **Prohibited** | Hard stop in `monetization-ethics.md`. |
| F | A product built from sources that are **opt-out by default**, or rated `high` re-identification risk | **Prohibited** | Hard stops in `monetization-ethics.md`. |
| G | Use of a data product to surveil or profile an identifiable person or business, to price-discriminate against a contributor, or for employment, credit or insurance decisions about identifiable people | **Prohibited** | Criterion E8. |
| H | Anything else (for example model training on tenant data, new partner feeds) | **Not covered, so not allowed** | `TODO(owner)` + `TODO(counsel)` to add a row before it starts. |

Who owns a derived aggregate is **undecided** (see the open questions in `monetization-ethics.md` section 7 and the `derived` rows of the ownership register). Until counsel decides, do not state in any customer or partner material that Vireek owns, or that tenants own, derived data. `TODO(counsel)`.

## 3. Required consent checks

Run **every** check before data from a tenant enters row B. A failed or missing check means the tenant's data is excluded; it never blocks the tenant's own service.

| # | Check | How it is met today | Evidence |
|---|---|---|---|
| C1 | **Opt-in, not opt-out** | Contribution is per data domain, off by default | `sde_consents` (status `granted` / `revoked`) |
| C2 | **Given by the account owner** | `sde_set_consent` refuses anyone but the account owner | `20270215000000_service_data_exchange.sql` |
| C3 | **Current, checked at build time** | Domain consent is joined live when cohorts are rebuilt; a revoked domain drops out of the next build | `sde_refresh_exchange`, `coop_accrue_benefits` |
| C4 | **Consent wording fits the purpose** | Each source flow records a `wording_fit` of `exact`, `partial` or `none`; `none` is not acceptable and `partial` needs a recorded counsel decision | `cross_tenant_flows`, criterion E1 |
| C5 | **Terms version recorded** | Each consent row stores the terms version accepted | `sde_consents.terms_version` |
| C6 | **Disclosure control** | Cohort floor of at least 5 distinct tenants (a higher floor for pricing); a product records its own `min_cohort_size` | SDE refresh; `data_product_reviews.min_cohort_size` |
| C7 | **Withdrawal honoured** | Excluded from every later build. Already-published aggregates are not recalculated | Section 5 below; `TOS_DPA_DRAFT_CLAUSES.md` item 5 |
| C8 | **Personal data has a counsel basis** | If a product contains personal data the database requires a `counsel_reference` before approval | `data_product_reviews` trigger |

Gaps to close (`TODO(owner)`): the "Aggregate statistics programme" in the draft clauses (owner-only, off by default) and the SDE domains are described separately. `[VERIFY]` which stored consent record backs each public product (`state_of_calls`, `vireek_insights`, `evidence_marketplace`) and write that mapping into each review's `source_flows`.

## 4. Approval flow for any external data product

An **external data product** is any dataset Vireek derives from customer data and releases to someone outside the tenant that supplied it. Flow (all staff actions are database functions; the actor is `auth.uid()`, never an argument):

| Step | Who | Action | Record |
|---|---|---|---|
| 1 Register | Engineering | Add the endpoint to `docs/data/external-data-endpoints.json`; call `assertDataProductApproved` in the function | CI: `npm run data:products:check` |
| 2 Request | Product owner | `data_product_request_review(...)`: purpose, recipients, endpoints, source flows, personal-data flag | `data_product_reviews` (pending) |
| 3 Privacy review | Reviewer who is **not** the requester | `data_product_record_privacy_review(...)`: risk, `min_cohort_size`, summary, E1–E8 attestations, counsel reference where needed | stamped reviewer and time |
| 4 Decide | Approver who is **not** the requester | `data_product_decide(id, 'approved' or 'rejected', reason, valid_days)` | stamped approver; expiry at most 366 days |
| 5 Release | Engineering | `DATA_PRODUCT_GATE_MODE=enforce` on the edge functions | gate logs `[data-product-gate]` |
| 6 Withdraw | Approver or counsel | `data_product_revoke(id, reason)` on a complaint, a consent problem or a change of purpose | event history, append-only |

Rules: a change of purpose, recipients, endpoints or sources is a **new review**. Every product is re-reviewed at least yearly because approvals expire. With one staff member nothing can be approved, by design. `TODO(owner)`: name the requester, reviewer and approver roles (owners are TBD in `docs/OWNERS.md`) and who stands in during absence. `TODO(counsel)`: whether the person who approves releases needs a legal sign-off for every product class, and which recipient terms satisfy E6.

`[VERIFY]` The gate defaults to **shadow** (logs, does not block) until `DATA_PRODUCT_GATE_MODE` is set to enforce, and the public report can stay cached by a CDN for up to an hour after a revocation. Until both are confirmed in the live project, treat this flow as recorded but not yet blocking.

## 5. Withdrawal and incidents

| Event | Rule |
|---|---|
| Tenant withdraws consent | Excluded from the next build. Published aggregates are not recalculated; say so in the customer terms (`TODO(counsel)`). |
| Account closed | Same as withdrawal; account-level erasure follows `delete-account`. |
| A recipient re-identifies, or is suspected to | Revoke the review, rotate or revoke that recipient's access, record the event, and bring in counsel (`TODO(counsel)`: notification duties). |
| A consent defect is found (wrong wording, a flow without opt-in) | Revoke the affected review until fixed; do not wait for the yearly expiry. |

## 6. Contract link and what the draft does not cover

[`TOS_DPA_DRAFT_CLAUSES.md`](../state-of-calls/TOS_DPA_DRAFT_CLAUSES.md) has draft Terms of Service wording for the optional aggregate statistics programme, a DPA addendum and a privacy-policy section. It is a **draft for counsel**. It does not yet cover: recipient licence terms and the re-identification ban (E6), ownership of derived data, the sub-processor list, retention of consent and audit records, and wording for products other than the public report. `TODO(counsel)`.

## 7. What the owner must supply

1. Roles that request, review and approve (section 4) and a deputy for each.
2. A decision on row H items (anything beyond A to G).
3. Which consent record backs each external product (section 3 gap).
4. Whether a minimum cohort above 5 applies to commercial products. The draft clause says at least 10 businesses; `monetization-ethics.md` question 5 asks the same.
5. Counsel references for every `TODO(counsel)` above, entered where the review asks for `counsel_reference`.

## 8. How to verify

| Check | Command |
|---|---|
| Every external endpoint is wired to the approval check | `npm run data:products:check` |
| Tables have ownership-register entries | `npm run data:register:check` |
| Doc links resolve | `npm run docs:links` |
| Database rules (separation of duties, expiry, revocation) | `supabase test db` (file: `supabase/tests/database/data_product_reviews.test.sql`) |
