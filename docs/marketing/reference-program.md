# Customer reference program

**Purpose.** Use real customers as references (logo, quote, case study, call) only with recorded, specific, unexpired permission.
**Status:** DRAFT. Owner: `TODO(owner): role/name`. Last reviewed: `TODO(owner): date`.
**Where it lives:** staff page `/staff/customer-references`, table `customer_references` (migration `20290315000000_customer_references.sql`), logic `src/lib/customerReferences.ts`.

`TODO(owner)` / `TODO(counsel)` mark what the repo cannot supply. Section 9 lists everything you must fill in.

## 1. What can be asked for

The scopes are fixed in the database and the UI. One consent record can cover several.

| Scope | Meaning (proposed wording, `TODO(counsel)` to confirm) |
|---|---|
| `logo` | Customer's logo shown on Vireek pages or decks |
| `quote` | A written quote, attributed as agreed |
| `case_study` | A story on `/customers` or `/case-studies`; must cover the name, quote and numbers shown |
| `video` | Recorded video appearance |
| `reference_call` | Vireek may give the contact's details to a prospect who asks for a call |
| `public_review` | Customer agrees to post or be quoted on a review site |

Never invent a quote, a number or a customer. A story with no consent stays "Illustrative example".

## 2. Who may be asked

- Eligibility: `TODO(owner)` (for example minimum tenure and a health state; health data: `/staff/customers`, [csm-model](../cs/csm-model.md)).
- Ask limit per customer per year: `TODO(owner)`.
- Never ask during an open dispute, a billing problem or an escalation: `TODO(owner)` confirm.

## 3. What a valid consent contains

A record can only be saved as **granted** when all of these are present (enforced by the database, not only the form):

| Field | Meaning |
|---|---|
| Scope(s) | At least one |
| Public name | Exactly how the customer agreed to be named |
| Consent date | Not in the future |
| Evidence reference | Where the written approval is stored (file path, document ID or ticket) |
| Approved by | Name and role of the customer representative who said yes |
| Valid through | Expiry date after the consent date |
| Contact role | Owner, general manager, operations lead, office manager, finance lead, technician lead or other |

Approver authority: `TODO(owner)` (who counts as able to approve for a business). Written-form requirements (email, signed form, e-signature): `TODO(counsel)`.

Locks: a grant's terms cannot be edited. To change scope, dates or approval, **revoke** it and record a new one. A revoked record is final and is kept. Only requests and refusals can be deleted.

## 4. Link to the case-study provenance rule

The rule is in `src/lib/customerStories.ts`: a story is "verified" only when `PROVENANCE[slug]` has `provenance: 'verified'`, a consent date, an evidence reference and an approver (`isConsentComplete`). This program does not change that rule or edit that file.

Workflow:
1. Record the grant here with the story selected (needs the `case_study` scope).
2. The page's **Case-study provenance check** shows "Ready" with a one-line entry. Paste it into `PROVENANCE` yourself (deliberate code change, reviewed like any other).
3. If a grant is revoked, expires or is found incomplete while the code still says verified, the page shows **Action needed**. Set the story back to `illustrative` within `TODO(owner)` days.
4. The newest grant or revocation for a story decides. A pending request or a refusal never overrides a valid grant.

Limits: the page reads the code's `PROVENANCE`; nothing runs on a schedule, so someone must open the page. `TODO(owner)`: who checks, how often.

## 5. Process

| Step | Who | Output |
|---|---|---|
| Choose candidate | `TODO(owner)` | Account on the list |
| Ask (state scope, where it appears, expiry, how to withdraw) | `TODO(owner)` | Record with status `requested` |
| Customer answers | Customer | Written approval stored at the evidence reference |
| Record the answer | Staff | `granted` (with all fields) or `declined` |
| Use | Marketing | Only within the recorded scope and before expiry |
| Renew or revoke | Staff | New record, or `revoked` with date |

Request wording and approval form: `TODO(owner)` / `TODO(counsel)`.

## 6. Expiry and renewal

- Valid through the expiry date, expired the day after. Expiry is computed on read; nothing needs updating.
- The page warns when a grant ends within 30 days (default in `EXPIRY_WARNING_DAYS`). `TODO(owner)`: confirm the lead time.
- Maximum term for a grant: `TODO(owner)` / `TODO(counsel)`. The database only requires an expiry after the consent date.
- Renewal is a new record with new evidence.

## 7. Revocation and takedown

- Customers can withdraw at any time. Revoke the record the same day it is received.
- Remove the reference from every place it appears within `TODO(owner)` days, including `PROVENANCE`, decks, the site and third-party pages. List of places: `TODO(owner)`.
- Material already distributed that cannot be recalled: `TODO(counsel)`.

## 8. Incentives, endorsements and data

- Rewards, discounts or other value in exchange for a reference or review: `TODO(counsel)`. Until decided, offer none.
- Disclosures required by advertising rules for endorsements: `TODO(counsel)`.
- Access: Vireek staff only (row-level security). Customers cannot see these records.
- Notes must not hold personal data about individuals. Contact name and email are personal data; collect the email only when the customer agreed to be contacted.

### Retention and removal

- Granted and revoked records are kept as evidence while a reference may still be in use. Retention period: `TODO(counsel)`.
- Deleting a customer account deletes its reference records (they never block erasure). Whether evidence must outlive the account: `TODO(counsel)`.
- Register entry: `customer_references` in `docs/data/ownership-register.data.json`.

## 9. What I need from you

- [ ] Program owner and review date
- [ ] Eligibility rules and ask limit (section 2)
- [ ] Who can approve for a customer; accepted written forms (section 3)
- [ ] Request wording and approval form (section 5)
- [ ] Check cadence and takedown days (sections 4 and 7)
- [ ] Maximum grant term and expiry warning lead time (section 6)
- [ ] Counsel: scope wording, incentives, endorsement disclosures, retention, recall (sections 1, 7, 8)

## 10. Review log

| Date | Reviewer | Change |
|---|---|---|
| `TODO(owner)` | `TODO(owner)` | Initial draft |
