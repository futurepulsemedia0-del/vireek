# Pilot agreement: template skeleton

> **TODO(counsel): DRAFT SKELETON. Not approved. Not legal advice. Contains no operative legal wording.**
> Every clause body below is empty on purpose. Counsel writes it. Do not send this file to a customer.
> `[square brackets]` are deal fields to fill in. **TODO(owner)** is a business decision nobody has recorded in the repo.
> "Product facts" columns say what the software actually does today, so counsel does not have to guess. They are not promises.

Companion: [pilot program](../../sales/pilot-program.md). Related drafts: `docs/compliance/renewal-disclosure.md`, `docs/compliance/cross-tenant-terms-draft.md`.

## 0. Deal fields

| Field | Value |
|---|---|
| Vireek contracting entity | TODO(owner) (legal name and address are not in the repo) |
| Customer legal name and address | [ ] |
| Customer account (email of the owner login) | [ ] |
| Pilot start date (`started_on`) | [YYYY-MM-DD] |
| Planned end date (`planned_end_on`) | [YYYY-MM-DD] |
| Governing law and venue | TODO(counsel) |
| Customer signatory and role | [ ] |
| Vireek signatory and role | TODO(owner) |

## 1. Parties, purpose and order of documents

| Clause | Body | Notes for counsel |
|---|---|---|
| 1.1 Parties and purpose | TODO(counsel) | |
| 1.2 Relationship to the main Terms of Service / DPA (which prevails) | TODO(counsel) | Terms and DPA live in `TermsContent` / `DpaContent`; versioning is described in `docs/LEGAL_TERMS_VERSIONING.md`. |

## 2. Scope

| Clause | Body | Product facts |
|---|---|---|
| 2.1 Modules and features included | TODO(counsel) | List: [ ]. Module access is controlled per account (`docs/ENTITLEMENTS.md`). |
| 2.2 Exclusions | TODO(counsel) | TODO(owner): outbound messages to the customer's own customers, integrations, number provisioning. |
| 2.3 Support during the pilot | TODO(counsel) | TODO(owner) |
| 2.4 Customer responsibilities (people, access, timely input) | TODO(counsel) | |

## 3. Term and ending

| Clause | Body | Product facts |
|---|---|---|
| 3.1 Duration and planned end | TODO(counsel) | TODO(owner): default length. |
| 3.2 Extension (who may agree, how, limits) | TODO(counsel) | TODO(owner) |
| 3.3 Early termination by either party | TODO(counsel) | |
| 3.4 What happens on the planned end if nothing is signed | TODO(counsel) | TODO(owner). The product does NOT end access automatically at `planned_end_on`; it only shows a reminder to staff. |

## 4. Fees

| Clause | Body | Notes |
|---|---|---|
| 4.1 Pilot fee, or no fee | TODO(counsel) | TODO(owner): fee policy. Subscription and Stripe behaviour during a pilot must be verified before any wording. |
| 4.2 Usage, overage and third-party costs | TODO(counsel) | See `docs/OVERAGE_AND_TOPUPS.md`. TODO(owner). |
| 4.3 Taxes | TODO(counsel) | |

## 5. Success criteria and measurement

| Clause | Body | Product facts |
|---|---|---|
| 5.1 Criteria and thresholds (schedule A) | TODO(counsel) | Measured only with: weekly calls, missed-call %, booking rate %, average job value, weekly revenue (paid jobs), recovered revenue, flagged calls. Definitions: `20270610000000_pilot_management.sql`. |
| 5.2 Baseline and its source | TODO(counsel) | Baseline is entered by staff; source is `pre_pilot_data`, `self_reported` or `estimated`. |
| 5.3 Meaning of a met / unmet criterion | TODO(counsel) | The pilot does not guarantee any outcome unless counsel and the owner decide to. TODO(owner). |
| 5.4 Measurement period | TODO(counsel) | Live window is the last 28 days of the pilot; weeks are 7-day UTC buckets from the start date. |

**Schedule A: criteria (copy from the deal note)**

| # | Outcome | Metric | Baseline | Threshold | Owner |
|---|---|---|---|---|---|
| 1 | | | | TODO(owner) | |

## 6. Data

| Clause | Body | Product facts |
|---|---|---|
| 6.1 Roles of the parties and data processing | TODO(counsel) | Data processing terms: `DpaContent`. Data map: `docs/compliance/data-map.md`. |
| 6.2 Data the customer provides and Vireek processes | TODO(counsel) | Calls, leads, customers, jobs of the customer's account; call recording and AI processing are described in `docs/compliance/dpia-voice-ai.md`. |
| 6.3 Use of pilot results by Vireek (internal) | TODO(counsel) | Staff-only metrics. Tenants cannot read the pilot tables. |
| 6.4 Use of results externally (case study, name, quote, logo) | TODO(counsel) | Needs separate, recorded consent. Scopes: `company_name`, `metrics`, `quote`, `logo`. Export is refused without `granted` consent covering `metrics`; each export is audited. Do not bundle this consent into signature silently. |
| 6.5 Withdrawal of consent | TODO(counsel) | Status `revoked` is supported. What happens to already-published material is undecided. |
| 6.6 Cross-tenant learning and aggregated data | TODO(counsel) | Off until the account owner turns it on per topic; see `docs/compliance/cross-tenant-terms-draft.md`. |
| 6.7 Retention, return and deletion at the end | TODO(counsel) | TODO(owner). Verify the real deletion path for a production account before any wording. |
| 6.8 Security | TODO(counsel) | Reference only what has been verified. TODO(owner). |
| 6.9 Third-party subprocessors | TODO(counsel) | |

## 7. Conversion

| Clause | Body | Notes |
|---|---|---|
| 7.1 Option to convert (who decides, deadline) | TODO(counsel) | TODO(owner) |
| 7.2 Plan, price and term on conversion | TODO(counsel) | TODO(owner): none defined in this repo. |
| 7.3 Automatic renewal and disclosures | TODO(counsel) | Follow `docs/compliance/renewal-disclosure.md`; wording is counsel's. |
| 7.4 If the customer does not convert | TODO(counsel) | See 3.4 and 6.7. |

## 8. Other clauses (counsel to decide which apply)

Confidentiality · intellectual property and feedback · warranties and disclaimers · liability limits · indemnities · publicity · assignment · notices · entire agreement · signatures. All TODO(counsel).

## 9. Before this template is used

1. Counsel drafts every clause and approves the data sections against the actual product behaviour listed above.
2. Owner supplies every TODO(owner).
3. Counsel decides whether the signed pilot agreement must be recorded as a versioned document in the app. TODO(counsel).
4. Store the signed copy and record where in the pilot's `consent_evidence` / deal note.
