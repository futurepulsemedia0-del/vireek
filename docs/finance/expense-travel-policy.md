# Expense and travel policy — fill-in template

> **DRAFT — not approved. Not a policy in force.** Owner: `TODO(owner)` · Approved by: `TODO(owner)` · Effective date: `TODO(owner)` · Next review: `TODO(owner)`.
> Every `TODO(owner)` is a company decision; every `TODO(counsel)` needs a tax, employment or legal adviser. Nothing here is tax or legal advice, and nothing here states that any control is already operating.
> This policy is **not** covered by the policy-approval workflow: `scripts/compliance/policies.mjs` only hashes `docs/compliance/policies/`. Approval has to be recorded another way until the owner decides to move or register it `[VERIFY]`.

## 1. Purpose, scope and terms

**Scope.** Business expenses and travel paid or reimbursed by Vireek for employees, contractors and officers: `TODO(owner)` (state who is in scope, and whether contractors follow it or their own agreement).

**Terms (aligned with the product).** The Vireek app already has an Expenses feature and a Per Diem feature for its customers' accounts. This policy reuses their words so finance, support and engineering mean the same thing. The product is **not** changed by this document.

| Term in this policy | Meaning | Where it exists in the product |
|---|---|---|
| Expense | One purchase claimed for business reasons, with vendor, date, amount, tax, category, payment method, optional receipt | `src/lib/expenses.ts`, migration `20270415000000_expenses.sql` |
| Expense status | Draft → Submitted → Approved or Rejected → Reimbursed | same |
| Per diem | A fixed daily **meal** allowance plus **lodging** at actual cost up to a nightly cap, for an out-of-town trip | `src/lib/perDiem.ts`, page `/dashboard/per-diem`, migration `20271210000100_per_diem_lodging.sql` |
| Trip (claim) | One out-of-town per diem claim. Status labels: Draft, Awaiting review, Approved, Rejected | same |
| Meal rate / lodging cap | Daily meal amount and nightly lodging ceiling, by city, else state, else account default | same |
| First/last-day percentage | Share of the meal rate paid on the first and last day of a trip | same |
| Minimum distance / overnight rule | A trip qualifies only past a one-way distance and, if required, with at least one overnight | same |
| Company card / personal card | Payment method on an expense. A company-card expense is not reimbursable | `expenses.payment_method`; card feed in `src/lib/cardFeed.ts` |
| Category "Meals & Travel" | Category used when a per diem trip is approved | per diem migration |

**What the product does today (read from the files above, not executed).** The database computes per diem amounts and does not trust the client. Approving a trip creates an expense and approves it through the same review function. Reviewers need the billing permission (or are the owner) and cannot review their own claim unless they are the account owner. A receipt hash blocks the same receipt being filed twice. These are product behaviours for customer accounts. They are **not** evidence that Vireek's own finance team follows them, and whether Vireek runs its own expenses through the product is `TODO(owner)`.

## 2. Decisions to make

| # | Decision | Value |
|---|---|---|
| 2.1 | Where Vireek's own expenses are filed (this product, accounting tool, other) | `TODO(owner)` |
| 2.2 | Expense categories and ledger accounts in use | `TODO(owner)` |
| 2.3 | Spending currency and how foreign-currency spend is converted | `TODO(owner)` (see [FX policy](fx-policy.md); no rate is set here) |
| 2.4 | Whether sales tax / VAT on expenses is recovered | `TODO(counsel)` |
| 2.5 | Tax treatment of reimbursements and allowances (what must be documented, what is taxable) | `TODO(counsel)` |
| 2.6 | Employment-law rules on reimbursing business costs, by country or state | `TODO(counsel)` |

## 3. Approval limits

Approval is by role, not by name. The approver must never be the person who incurred the expense. This matches the "requester ≠ approver" rule in [maker-checker](../security/maker-checker.md). One-person exception (a sole owner with no other active member): `TODO(owner)`.

| Amount per expense or trip (currency: `TODO(owner)`) | Approver role | Second approver |
|---|---|---|
| Up to `TODO(owner)` | `TODO(owner)` (for example direct manager) | None / `TODO(owner)` |
| Above `TODO(owner)` up to `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |
| Above `TODO(owner)` | `TODO(owner)` | `TODO(owner)` |
| Expenses of an approver's own manager | `TODO(owner)` | — |
| Expenses of the most senior officer | `TODO(owner)` | — |

Rules to confirm: no splitting a purchase to stay under a limit `TODO(owner)`; pre-approval needed before booking travel above `TODO(owner)`; approval window `TODO(owner)` business days.

## 4. Receipts and records

| Rule | Value |
|---|---|
| Receipt required from amount | `TODO(owner)` |
| Accepted formats | `TODO(owner)` |
| Missing-receipt statement allowed? Conditions and cap | `TODO(owner)` |
| Lodging always needs a receipt | `TODO(owner)` (the product's per diem rules have a switch for this) |
| Submission deadline after the expense date | `TODO(owner)` days |
| Retention period for receipts and claims | `TODO(counsel)` |

> Alignment note: the product's expense flow currently requires a receipt at a fixed threshold in code (`RECEIPT_REQUIRED_CENTS` in `src/lib/expenses.ts`, mirrored in `save_expense()`). If the company threshold above differs, either use the product's threshold for in-product expenses or record the difference here. Do not assume they match `[VERIFY]`.

## 5. Travel

| Topic | Rule |
|---|---|
| Who books (self-service tool, assistant, `TODO(owner)`) | `TODO(owner)` |
| Preferred vendors or booking tool | `TODO(owner)`; name no vendor until the owner picks one |
| Air, rail and ground class | `TODO(owner)` |
| Lodging nightly ceiling by location | `TODO(owner)` |
| Rental car, ride-hail, personal vehicle | `TODO(owner)` |
| Personal vehicle: mileage rate and its source | `TODO(owner)` (do not copy a rate from memory; use the official source the owner picks) |
| Personal travel combined with a business trip | `TODO(owner)` |
| International travel: pre-approval, advisories, insurance | `TODO(owner)` / `TODO(counsel)` |
| Cancellations and unused tickets | `TODO(owner)` |

## 6. Per diem

Choose **one** method per travel type and state it. The product supports the allowance method; it does not support "actual cost for meals".

| Question | Value |
|---|---|
| Method for meals: per diem allowance, or actual cost with a cap | `TODO(owner)` |
| Source of rates (an official published schedule, or company-set) | `TODO(owner)` |
| Daily meal rate; city and state overrides | `TODO(owner)` |
| Nightly lodging cap; city and state overrides | `TODO(owner)` |
| First/last-day percentage | `TODO(owner)` |
| Minimum one-way distance for a trip to qualify | `TODO(owner)` |
| Overnight stay required? | `TODO(owner)` |
| Meals already provided (conference, client): deduct or not | `TODO(owner)` |
| Who may change these rates, and how often they are reviewed | `TODO(owner)` |
| Whether the allowance is taxable or needs substantiation | `TODO(counsel)` |

Alignment note: customer accounts configure these same fields in `/dashboard/per-diem`. The values a customer chooses are theirs; they are not Vireek's recommendation and this policy does not suggest defaults.

## 7. Company cards and reimbursement

| Topic | Rule |
|---|---|
| Who may hold a company card | `TODO(owner)` |
| Card issuer and programme | `TODO(owner)` (no issuer is named here) |
| Per-card and monthly limits | `TODO(owner)` |
| Allowed and blocked merchant categories | `TODO(owner)` |
| Receipt for every card transaction, and the deadline | `TODO(owner)` |
| Lost or stolen card: who to tell and how fast | `TODO(owner)` |
| Personal use of a company card | `TODO(owner)` (state the consequence and the repayment rule) |
| Card cancelled when a person leaves | `TODO(owner)` (link to [onboarding and offboarding](../compliance/policies/onboarding-offboarding.md)) |
| Reimbursement method (bank transfer, payroll, other) | `TODO(owner)` |
| Reimbursement target time after approval | `TODO(owner)` business days |
| Pay in the claimant's local currency? | `TODO(owner)` |

Rule carried over from the product, to confirm for the company: an expense paid with a company card is **not** reimbursable.

## 8. Not reimbursable, exceptions and violations

- Not reimbursable (list): `TODO(owner)`.
- Exception process (who may grant, how recorded): `TODO(owner)`.
- Consequences of false or duplicate claims; recovery of overpayments: `TODO(owner)` / `TODO(counsel)`.
- Reporting suspected misuse: use the route in [ethics channel](../compliance/ethics-channel.md) `[VERIFY it covers expense concerns]`.

## 9. Review of this policy

Owner reviews at least every `TODO(owner)` months. Finance samples approved claims every `TODO(owner)`; sampling results are kept with the policy. Review of the sample is not evidence of compliance until someone has done it.

## What the owner must supply

1. Owner, approver, effective date and review cadence.
2. All approval limits and roles (section 3) and the sole-owner exception.
3. Receipt threshold, formats, deadlines and retention (section 4); retention needs counsel.
4. Travel rules and any vendor or booking tool (section 5).
5. Per diem method, rates, rules and source (section 6); tax treatment needs counsel.
6. Card issuer, limits and reimbursement method (section 7).
7. Currency approach (links to the FX policy), tax recovery, and employment-law reimbursement rules by jurisdiction (counsel).
