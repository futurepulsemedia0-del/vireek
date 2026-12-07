# Conflict-of-interest (COI) policy and procedure — Vireek staff

> **DRAFT — not approved.** Owner: `TODO(owner)` · Approved by: `TODO(owner)` · Effective: `TODO(owner)` · Next review: `TODO(owner)`.
> This is an internal governance template, not legal advice. Anything marked `TODO(counsel)` needs review before use
> (employment law, data protection and contract wording differ by country). Customer advisory board members follow a
> separate document: `docs/customer-advisory/conflict-of-interest-rules.md`.

## 1. Purpose and scope

Anyone working for Vireek in a staff capacity declares interests that could influence, or reasonably look like they
influence, their decisions for Vireek. Declaring is not an accusation; most declarations are cleared.

- **Who:** `TODO(owner)` — employees, contractors, founders, advisers with staff access. Applies to anyone with `profiles.is_staff = true`.
- **What counts:** the types below. When unsure, declare.

| Type (form value) | Example |
|---|---|
| `financial_stake` | Shares, options or debt in a vendor, competitor or customer |
| `outside_employment` | Paid work or consulting elsewhere |
| `board_or_advisory_role` | Seat on another organisation's board or advisory group |
| `family_or_close_relationship` | A relative or close partner at a vendor, customer or competitor, or in Vireek's hiring chain |
| `vendor_or_customer_tie` | Ownership of, or a commercial arrangement with, a Vireek vendor or customer |
| `gift_or_hospitality` | Gifts or hospitality above the threshold in §5 |
| `other` | Anything else a reasonable person would want known |

## 2. When to declare

1. **On joining** (before access is granted — `TODO(owner)`: tie to the onboarding checklist in `docs/compliance/policies/onboarding-offboarding.md`).
2. **Whenever something changes**, before acting on the matter.
3. **Every year**, by confirming the *annual declaration* in the app (the "all my interests are listed, or I have none" statement).
   The app reminds you from day 335 and marks the declaration overdue after day 365.

## 3. How to declare

1. Sign in and open **`/staff/coi`**.
2. **Declare an interest:** choose the type, name the person or organisation, describe the interest and how it could touch your work.
3. **Annual declaration:** tick the confirmation and submit. This is a separate record, not an interest.
4. You can **withdraw** a declaration when the interest ends. Declarations are never edited or deleted; to correct one, withdraw it and submit a new one.

## 4. Review

| Status | Meaning | Who sets it |
|---|---|---|
| `pending_review` | Submitted, not yet reviewed | system |
| `cleared` | Reviewed; no action needed | reviewer |
| `mitigation_required` | Allowed only with safeguards (note is mandatory) | reviewer |
| `mitigated` | Safeguards are in place (note is mandatory) | reviewer |
| `withdrawn` | Declarant ended the interest; final | declarant |

- **Reviewer** = Vireek staff whose profile role is `owner` or `admin` (as implemented in `coi_is_reviewer()`).
  `TODO(owner)`: confirm this is the right group, and name a back-up reviewer.
- **Target time to first review:** `TODO(owner)` (the app does not enforce one).
- **Allowed moves:** `pending_review` → `cleared` / `mitigation_required` / `mitigated`; `mitigation_required` → `mitigated` / `cleared`.
- **Self-review.** A one-person or very small company may have no independent reviewer. The app allows it but marks the record
  *"Reviewed by the declarant (not independent)"*. Do not describe such records as independently reviewed.
  `TODO(owner)`: name an external reviewer (adviser, board member) for declarations by reviewers.
- Typical safeguards (examples only): recusal from the decision, no access to the vendor's contract data, second approver, divestment. `TODO(owner)`.

## 5. Gifts and hospitality

Declare gifts or hospitality worth more than `TODO(owner): threshold and currency`. Never accept cash or anything offered to influence a decision. `TODO(counsel)`: anti-bribery wording per operating country.

## 6. Data handling

- Stored in `coi_declarations` (the declaration) and `coi_declaration_events` (append-only history). Migration: `supabase/migrations/20290312000101_coi_declarations.sql`.
- Visible to the declarant and to reviewers only. Not visible to other staff or to customers.
- Declarations can contain personal details about the declarant and third parties (family, finances). Ask people to keep entries factual and minimal.
- **Retention:** `TODO(counsel)` — period and lawful basis per jurisdiction. Rows are deliberately **not** deleted by the app and are not covered by account erasure.
- **Access requests by the declarant:** `TODO(counsel)`.

## 7. Annual re-declaration reminder

- Job `vireek-coi-reminders` (pg_cron, daily 06:15 UTC) runs `coi_send_due_reminders()`.
- It writes one in-app notification (type `coi_redeclaration`, link `/staff/coi`) to each staff member with no annual declaration, or one 335+ days old, at most once every 14 days.
- **Limits:** in-app only (no email/SMS). If `pg_cron` is not enabled the migration skips scheduling silently, so run the function from another scheduler. The notification appears in the staff member's own account bell. `[VERIFY]` for staff who are team members of another account.

## 8. Breaches

Failing to declare, or hiding an interest, is handled under `TODO(owner)`: HR/contract process. Concerns about someone else can go through the ethics channel (`docs/compliance/ethics-channel.md`, draft). `TODO(counsel)`: consequences wording.

## 9. Register of this document's owner inputs

| # | Needed | Section |
|---|---|---|
| 1 | Document owner, approver, effective and review dates | header |
| 2 | Who is in scope | §1 |
| 3 | Onboarding hook | §2 |
| 4 | Reviewer group, back-up and external reviewer | §4 |
| 5 | First-review target time | §4 |
| 6 | Gift threshold and anti-bribery wording | §5 |
| 7 | Retention period, lawful basis, access-request process | §6 |
| 8 | Consequences wording | §8 |
