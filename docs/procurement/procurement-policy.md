# Procurement policy — fill-in template

> **DRAFT — not approved. Not a policy in force.** Owner: `TODO(owner)` · Approved by: `TODO(owner)` · Effective date: `TODO(owner)` · Next review: `TODO(owner)`.
> `TODO(owner)` = company decision. `TODO(counsel)` = legal or contractual decision. This is Vireek's **internal** buying policy. It makes no compliance claim and names no vendor, price or contract.
> Not covered by the policy-approval workflow (`scripts/compliance/policies.mjs` only hashes `docs/compliance/policies/`). Record approval another way until the owner decides otherwise `[VERIFY]`.

## 1. Scope and terms

Scope: purchases of goods and services by Vireek, including software, cloud and data providers, contractors, and anything that processes personal data. Exclusions: `TODO(owner)` (for example payroll, taxes, benefits).

Do not confuse this with the product. Vireek's app has Purchase Requests, RFQs, Vendor Quotes, Purchase Orders and Goods Receipts for **customer** accounts (migration `20261111000000_vendor_procurement_os.sql`, with `vendors` and `purchase_orders` tables). That feature is the customers' buying tool and is not Vireek's own register. Vireek's own vendor register is `vendor_reviews` (see section 4).

| Term | Meaning here |
|---|---|
| Vendor | Any outside party Vireek pays or shares data with |
| Sub-processor | A vendor that processes customers' personal data for Vireek; the public list is `src/lib/subprocessors.ts` |
| Contract owner | The one named person accountable for a vendor relationship and its renewal |
| Criticality | critical / high / medium / low, as used in `vendor_reviews`; management decides |

## 2. Thresholds

Amounts are per purchase, or per contract per year if higher (`TODO(owner)`). Currency: `TODO(owner)`.

| Band | Annual contract value | What is required |
|---|---|---|
| A | up to `TODO(owner)` | `TODO(owner)` (for example one approver, no quote) |
| B | above A up to `TODO(owner)` | `TODO(owner)` (for example `TODO(owner)` written quotes) |
| C | above B | `TODO(owner)` (for example formal comparison, due diligence in section 4, counsel review of terms) |
| Any band | Personal data, production access, or customer-facing function | Section 4 always applies, whatever the amount `TODO(owner)` |
| Any band | Sole-source or urgent buy | Written reason and approver `TODO(owner)` |

Rules to confirm: no splitting purchases to stay in a lower band; auto-renewals count as new purchases at renewal `TODO(owner)`; free tiers and trials are still vendors if they touch company or customer data `TODO(owner)`.

## 3. Approval matrix

Approval is by role. The requester must not approve their own purchase (same rule as [maker-checker](../security/maker-checker.md)). Sole-owner exception: `TODO(owner)`.

| Decision | Requester | Approver | Second approver / consulted |
|---|---|---|---|
| Band A purchase | `TODO(owner)` | `TODO(owner)` | — |
| Band B purchase | `TODO(owner)` | `TODO(owner)` | Finance `TODO(owner)` |
| Band C purchase | `TODO(owner)` | `TODO(owner)` | Finance, security, counsel `TODO(owner)` |
| New vendor that handles personal data | `TODO(owner)` | `TODO(owner)` | Security and privacy `TODO(owner)` |
| Contract signature | — | Authorised signatory `TODO(owner)` | Counsel review `TODO(counsel)` |
| Renewal or price increase | Contract owner | `TODO(owner)` | Finance |
| Termination | Contract owner | `TODO(owner)` | Counsel for notice terms `TODO(counsel)` |
| Exception to this policy | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |

## 4. Vendor due diligence

The review process, register and reminders are defined in [Vendor and sub-processor management policy](../compliance/policies/vendor-management.md). This section only adds the steps a buyer follows before signing. Do not copy that policy's text here.

1. **Check the register first.** Does the vendor already exist in `vendor_reviews` (staff-only table, seeded from code by `node scripts/compliance/gen-vendor-review-seed.mjs --check`)? If yes, reuse its review. If no, a new row is part of onboarding the vendor (`--emit-missing` prints the idempotent INSERT for a migration).
2. **Classify.** Propose a criticality using the tiers in [vendor exit plans](../vendor-exit/README.md). Management decides. `TODO(owner)`
3. **Data and transfers.** Record what data the vendor sees and where it goes. Update [data map](../compliance/data-map.md) and [transfers and contracts](../compliance/transfers-and-contracts.md). A data processing agreement is needed if personal data is processed `TODO(counsel)`.
4. **Sub-processor list.** If the vendor is a sub-processor, update `src/lib/subprocessors.ts` (and the last-updated date) before the vendor goes live. Customer notice duties follow the customer agreements `TODO(counsel)`.
5. **Security evidence.** Ask for what the owner decides is enough (for example a security report or questionnaire). List accepted evidence: `TODO(owner)`. A document received is evidence of receipt only; it is not proof the vendor is secure `[VERIFY]`.
6. **Sanctions and restricted parties.** Screening approach is `TODO(owner)` / `TODO(counsel)`. See [sanctions screening](../compliance/sanctions-screening.md); no screening provider is integrated there.
7. **Insurance, licences and subcontractors.** Requirements `TODO(owner)` / `TODO(counsel)`. For field subcontractors in the product, the worksheet is [licence and COI](../vendors/license-and-coi.md); it is a customer-feature worksheet, not Vireek's own vendor rule.
8. **Exit plan.** Add or confirm a page under [vendor exit plans](../vendor-exit/README.md). Vendors in the code scan already have one; others need one added `TODO(owner)`.
9. **Record the review.** Set last-reviewed date, outcome and at least one evidence link in `vendor_reviews`; the database rejects a review without evidence. Assign `owner_role` (empty by default).
10. **Approve** per the matrix in section 3, then sign.

## 5. Contracts

**Contract owner.** Every vendor has one named contract owner (a role in the register: `vendor_reviews.owner_role`; the person goes in the table below until the owner decides otherwise). Backup: `TODO(owner)`. Owners for security, billing and compliance areas are tracked in [OWNERS](../OWNERS.md); several are still unassigned there.

**Contract register.** The repository has no table that stores Vireek's own vendor contract terms or renewal dates. The `contract_renewal_alerts` migration (`20261004000000`) is for customers' commercial service contracts, not for this. `vendor_reviews.next_due_on` is the next **review** date, not a contract renewal date. Keep this table (or another system) and state which one is the source of truth: `TODO(owner)`.

| Vendor | Contract owner | Start | Term | Renewal / notice date | Auto-renews? | Annual value | Notes |
|---|---|---|---|---|---|---|---|
| `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | `TODO(owner)` | |

Terms to check before signing (counsel decides wording): term and renewal, notice period, price changes, liability caps, data protection, security obligations, audit rights, exit and data return, governing law, termination. `TODO(counsel)`

## 6. Renewal tracking

| Step | When | Who |
|---|---|---|
| Review upcoming renewals in the contract register | every `TODO(owner)` | Contract owner |
| Decide renew / renegotiate / replace | at least `TODO(owner)` days before the notice date | Contract owner + approver per section 3 |
| Re-run due diligence | before renewal if the review is overdue, or the vendor's role or data changed | Contract owner |
| Record outcome | at renewal | Contract owner |

The register already sends review reminders: the daily job `vireek-vendor-review-evaluate` (pg_cron, 06:23 UTC where pg_cron is enabled) opens reminders, and the `vendor-review-reminders` function e-mails one digest to staff. Lead times are proposals `[VERIFY]`. These cover reviews only. A reminder for **contract notice dates** does not exist; the owner chooses between a calendar process and building one `TODO(owner)`.

## 7. Records and review of this policy

Retention of contracts, quotes and approvals: `TODO(counsel)`. Owner reviews this policy every `TODO(owner)` months and after any vendor incident. Review of the register is evidence that someone looked, not that vendors are compliant.

## What the owner must supply

1. Owner, approvers, effective date, review cadence.
2. Currency and every threshold in section 2; the approval roles in section 3 and the sole-owner exception.
3. Criticality decisions, accepted security evidence, sanctions approach and insurance requirements (section 4).
4. The source of truth for contract terms and renewal dates, the contract owners and the notice-reminder method (sections 5 and 6).
5. Counsel: DPA requirement, contract terms, sub-processor notice duties, retention.
