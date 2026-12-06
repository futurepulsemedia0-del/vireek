# Fundraising pack: term sheet, SAFE and 409A (glossary and checklist)

> **Educational template. Not legal, tax or investment advice.** Owner: _TODO(owner)_ · Reviewed by counsel: _pending_ · Last review: _pending_.
> It states no fact about Vireek's cap table, valuation, investors or any round. Every legal or tax judgment is **TODO(counsel)**; every company fact is **TODO(owner)**. Terms and practices differ by country, state and investor, so confirm anything you rely on with qualified counsel and, for 409A, a qualified valuation provider.

## 1. How to use this pack

1. Read the glossary (section 2) so everyone uses the same words.
2. Fill the round facts (section 3), then work through the document checklists (sections 4–6).
3. Build the data room (section 7) from the same categories the app already uses.
4. Send the filled pack to counsel before any document is signed or shared with an investor.

## 2. Glossary (general meanings; deal terms vary) — TODO(counsel)

| Term | Plain-language meaning |
|---|---|
| Term sheet | A short summary of proposed deal terms from an investor. Usually mostly non-binding, with a few parts commonly binding (confidentiality, exclusivity). Which parts bind is **TODO(counsel)**. |
| Pre-money / post-money valuation | Company value before / after the new investment is counted. |
| Cap table | The ledger of who owns what: shares, options, convertibles, with fully diluted counts. |
| Fully diluted | Ownership counted as if all options, warrants and convertibles were exercised or converted. |
| Option pool | Shares reserved for future employee grants; often resized in a priced round. |
| Preferred / common stock | Preferred usually carries investor rights (liquidation preference, protective provisions); common is typically held by founders and employees. |
| Liquidation preference | Who is paid first, and how much, if the company is sold or wound up. |
| Anti-dilution | Protection for investors if later shares are sold at a lower price. |
| Pro rata right | An investor's right to join future rounds to keep their percentage. |
| Board seat / observer | Investor representation on, or attendance at, board meetings. |
| Protective provisions | Actions that need investor consent (new share classes, sale, debt, and so on). |
| Vesting and cliff | Earning shares or options over time; a cliff is an initial period before any vest. |
| 83(b) election | A US tax election relevant to some restricted stock. Whether it applies is **TODO(counsel)**. |
| SAFE | "Simple Agreement for Future Equity": an investor pays now and receives equity later, usually at the next priced round. Not debt, no interest or maturity date in the standard form. |
| Valuation cap | Maximum valuation used to convert a SAFE or note. |
| Discount | Percentage reduction off the next round's price used for conversion. |
| MFN (most favoured nation) | Lets an investor take better terms given to later SAFE holders. |
| Pre-money vs post-money SAFE | Differs in whether the SAFE's own conversion is counted in the cap calculation; changes dilution maths. |
| Convertible note | Debt that converts to equity, usually with interest and a maturity date. |
| Side letter | Separate agreement granting an investor extra rights (for example information or pro rata). |
| 409A valuation | An independent appraisal of the fair market value of a US private company's common stock, used to set option strike prices. Tax rules: **TODO(counsel)**. |
| Strike (exercise) price | Price an optionee pays per share; typically not set below the common stock's fair market value. |
| Safe harbor (409A) | A way to obtain a presumption of reasonableness for a valuation, commonly tied to using a qualified independent appraiser and recent, still-valid reports. Conditions: **TODO(counsel)**. |
| Material event | A development (new round, major deal, big change in outlook) that can make an older 409A report stale. |
| Data room | An organised, access-controlled set of documents shared with investors during diligence. |
| Due diligence | The investor's review of the company's finances, legal position, customers, people and technology. |
| Disclosure schedule | A list of exceptions to the company's statements in the financing agreement. |
| Securities exemption (for example Reg D, Form D) | Filings and rules that let a private company sell securities without full registration. Applicability and deadlines: **TODO(counsel)**. |

## 3. Round facts (owner to fill)

| Fact | Value |
|---|---|
| Legal entity, jurisdiction and entity type | TODO(owner) |
| Instrument under discussion (SAFE, note, priced round) | TODO(owner) |
| Target raise amount and use of funds | TODO(owner) |
| Existing instruments and holders | TODO(owner) (source: cap table) |
| Lead investor and counsel for each side | TODO(owner) |
| Target timeline | TODO(owner) |
| Last 409A date and provider (if any) | TODO(owner) |

## 4. Term sheet checklist

| Document or step | Who prepares | Status |
|---|---|---|
| Investor's draft term sheet | Lead investor or their counsel | [ ] |
| Company's review memo (price, pool, rights, board, binding terms) | Founders with company counsel | [ ] |
| Current cap table and pro forma post-round cap table | Founders / finance, checked by counsel | [ ] |
| Confidentiality and exclusivity (no-shop) terms reviewed | Company counsel | [ ] |
| Signed term sheet | Authorised officer, after counsel review | [ ] |
| Definitive agreements (stock purchase, investor rights, voting, charter changes) | Investor counsel drafts; company counsel responds | [ ] |
| Board and stockholder approvals | Company counsel / corporate secretary | [ ] |
| Disclosure schedule | Company counsel with owner input | [ ] |
| Closing set and securities filings | Company counsel | [ ] |

## 5. SAFE checklist

| Document or step | Who prepares | Status |
|---|---|---|
| Choice of form (version, pre- or post-money) and key terms (cap, discount, MFN, pro rata) | Founders with counsel | [ ] |
| Board approval to issue SAFEs | Company counsel / corporate secretary | [ ] |
| SAFE agreement per investor | Company counsel | [ ] |
| Pro rata or other side letters | Company counsel | [ ] |
| Investor eligibility confirmation and securities filings | Company counsel | [ ] |
| Cap table showing SAFEs as-converted scenarios | Founders / finance | [ ] |
| Conversion mechanics reviewed before the next priced round | Counsel and finance | [ ] |
| Signed copies filed in the data room (legal category) | Owner | [ ] |

## 6. 409A checklist

| Document or step | Who prepares | Status |
|---|---|---|
| Decide whether a 409A is needed (option grants planned, last report age, material events) | Founders with counsel | [ ] |
| Select independent valuation provider | Owner | [ ] |
| Information request pack: financials, cap table, projections, recent financings, material events | Finance / owner | [ ] |
| Draft report review for factual errors | Owner, then counsel | [ ] |
| Final report and effective date | Valuation provider | [ ] |
| Board adoption of the valuation before option grants | Board with counsel | [ ] |
| Re-valuation trigger list (new round, major contract, large change in forecast) | Finance / owner | [ ] |
| Report filed in the data room (financial category) | Owner | [ ] |

## 7. Data room checklist

Source of truth: `DATA_ROOM_CATEGORIES` and `DATA_ROOM_ITEMS` in `src/lib/valuation.ts` (7 categories, 31 items; status values `not_started`, `in_progress`, `ready`, `not_applicable`). The rows below are copied from that file. **Caveat:** that list was written for a field-service business owner preparing to sell, so some hints (for example maintenance plan roster, EPA permits) describe a customer's business. Use the **Vireek-specific version** column to say what Vireek itself would provide, or mark the row not applicable. Do not assume an item applies.

### Financial (`financial`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `fin_pl_3y` | Profit and loss statements, last 3 years | Year-end and trailing 12 months. | 3 | TODO(owner) |
| [ ] | `fin_bs_3y` | Balance sheets, last 3 years | Year-end balance sheets. | 3 | TODO(owner) |
| [ ] | `fin_monthly_ytd` | Monthly financials, year to date | Current-year monthly P&L. | 2 | TODO(owner) |
| [ ] | `fin_addbacks` | Owner add-backs schedule with support | Each add-back with a receipt or statement. | 3 | TODO(owner) |
| [ ] | `fin_ar_ap` | A/R and A/P aging reports | Dated within the last 30 days. | 2 | TODO(owner) |
| [ ] | `fin_debt` | Debt, loan and lease schedule | Lender, balance, rate, maturity. | 2 | TODO(owner) |
| [ ] | `fin_bank` | Bank and merchant statements, last 12 months | Business accounts and card processors. | 1 | TODO(owner) |

### Tax (`tax`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `tax_returns_3y` | Business tax returns, last 3 years | Filed returns with schedules. | 3 | TODO(owner) |
| [ ] | `tax_filings` | Sales and payroll tax filings | Recent filings and any clearance letters. | 2 | TODO(owner) |

### Legal and compliance (`legal`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `leg_entity` | Entity documents and ownership | Formation papers, operating agreement, cap table. | 3 | TODO(owner) |
| [ ] | `leg_licenses` | Licenses and certifications | Trade, contractor, EPA and local permits. | 3 | TODO(owner) |
| [ ] | `leg_insurance` | Insurance policies and loss runs | Current policies and 5-year loss history. | 2 | TODO(owner) |
| [ ] | `leg_disputes` | Litigation, claims and dispute summary | Open and closed matters, or a written “none”. | 2 | TODO(owner) |
| [ ] | `leg_brand` | Brand, domain and phone number ownership | Proof the company, not a person, owns them. | 1 | TODO(owner) |

### Customers and sales (`customers`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `cus_top20` | Top 20 customers by revenue, 3 years | Revenue per customer per year. | 3 | TODO(owner) |
| [ ] | `cus_plans` | Maintenance plan roster and renewal rates | Active members, price, renewal history. | 3 | TODO(owner) |
| [ ] | `cus_contracts` | Commercial and builder contracts | Signed agreements with terms. | 2 | TODO(owner) |
| [ ] | `cus_leads` | Lead sources and marketing spend by channel | Cost per lead and per booked job. | 2 | TODO(owner) |
| [ ] | `cus_reviews` | Reviews and reputation summary | Ratings and counts by platform. | 1 | TODO(owner) |

### Operations (`operations`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `ops_jobs` | Job history: revenue and margin by service line | Export 3 years of completed jobs. | 3 | TODO(owner) |
| [ ] | `ops_sops` | SOP library and training materials | Documented processes and onboarding. | 2 | TODO(owner) |
| [ ] | `ops_pricing` | Price book and pricing policy | Current prices and discount rules. | 1 | TODO(owner) |
| [ ] | `ops_vendors` | Key vendor and supplier agreements | Terms, rebates, exclusivity. | 1 | TODO(owner) |

### People (`people`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `ppl_roster` | Employee roster with pay, tenure and certifications | One row per person. | 3 | TODO(owner) |
| [ ] | `ppl_org` | Org chart and role descriptions | Who reports to whom. | 2 | TODO(owner) |
| [ ] | `ppl_agreements` | Employment, non-compete and contractor agreements | Signed copies. | 2 | TODO(owner) |
| [ ] | `ppl_benefits` | Benefits, PTO and payroll liabilities | Accrued PTO and benefit costs. | 1 | TODO(owner) |

### Assets and leases (`assets`)

| Done | Item key | Document | Hint in code | Weight | Vireek-specific version |
|---|---|---|---|---|---|
| [ ] | `ast_vehicles` | Vehicle and fleet list with titles and loans | VIN, owner of record, lien holder. | 2 | TODO(owner) |
| [ ] | `ast_leases` | Real estate leases and landlord consent | Terms and assignment rights. | 2 | TODO(owner) |
| [ ] | `ast_equipment` | Equipment and tool inventory | Major equipment with age and condition. | 1 | TODO(owner) |
| [ ] | `ast_inventory` | Parts inventory and valuation | Count and cost on a stated date. | 1 | TODO(owner) |

### Fundraising items not in `DATA_ROOM_ITEMS` (owner to confirm)

| Done | Document | Category to file under | Who prepares |
|---|---|---|---|
| [ ] | Cap table (current and pro forma) | legal | Founders / finance, counsel review |
| [ ] | Executed SAFEs, notes and side letters | legal | Counsel |
| [ ] | Board and stockholder consents and minutes | legal | Corporate secretary / counsel |
| [ ] | 409A report(s) | financial | Valuation provider |
| [ ] | IP assignment and invention agreements | legal | Counsel (see `../ip/README.md`) |
| [ ] | Metrics definitions and board pack | financial | Finance (see `metrics-definitions.md`, `board-pack-template.md`) |
| [ ] | Security and compliance evidence (draft policies, not certifications) | operations | Security owner (see `../compliance/SOC2_READINESS.md`, `../compliance/policies/README.md`) |
| [ ] | Insurance summary | legal | Owner (see `../compliance/insurance-program.md`) |
| [ ] | Sub-processor and vendor list | operations | Owner (see `../compliance/subprocessor-reconciliation.md`) |
| [ ] | Employee handbook | people | Owner (see `../hr/employee-handbook.md`) |
| [ ] | Securities filings and exemption notices | legal | Counsel |

## 8. Using the app's data-room tracker

`src/lib/valuation.ts` stores each item's status and note per account owner (`data_room_items`, filtered by `accountOwnerId`/`user_id`). That tracker is a **customer-facing exit-readiness feature**. Whether Vireek tracks its own raise there, in a spreadsheet, or in a dedicated data-room tool is **TODO(owner)**. Do not upload investor-confidential documents to any feature until its access model has been reviewed (**TODO(counsel)** for confidentiality terms).

## 9. Open items the owner must supply

- Entity, jurisdiction, instrument, raise size, timeline (section 3)
- Real cap table and any existing SAFEs or notes
- Name of company counsel and valuation provider
- Which data-room rows apply to Vireek and their Vireek-specific versions
- Date and provider of any existing 409A

## 10. Open items for counsel

- Which term sheet clauses are binding in the relevant jurisdiction
- SAFE form and pre-/post-money choice, securities exemption and filing deadlines
- 409A applicability, safe-harbor conditions and refresh triggers
- Confidentiality terms for the data room
