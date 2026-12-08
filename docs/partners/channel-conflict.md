# Channel conflict rules

Deal registration, territory overlap, direct versus partner, and escalation. Companion to [program.md](./program.md) and [enablement.md](./enablement.md).

Labels: **Built** = in the repo and cited. **PROPOSED** = starting rule, not enforced by code. **TODO(owner)** = commercial term Vireek must set. **TODO(counsel)** = needs a lawyer. **[VERIFY]** = check live before promising.

Owners are TBD. Nothing here is a contract. No commercial number is set by this document or by the migration.

---

## 1. What exists today

| Mechanism | What it decides | Status |
|---|---|---|
| Link attribution (`/r/:code`, `attribute_partner_referral`) | Which partner is credited when a referred user signs up. One referral per user, ever (unique index). The browser keeps **one** code for 30 days; a later partner click overwrites it | Built |
| Self-dealing guard | A partner owner or member who signs up through their own code is not credited | Built (scope migration) |
| **Deal registration** (`partner_deal_registrations`) | Which partner holds the claim on a named prospect before signup. First claim wins | Built (`20290314000001_partner_deal_registrations.sql`) |
| Territory exclusivity (`territory_exclusivities`) | A Vireek **customer account** holding one trade in a ZIP. Staff-managed. Not a partner entitlement | Built, separate from partners |

Deal registration and link attribution are **not connected in code**. Registering a deal does not change who is credited on signup and does not change any commission.

## 2. Deal registration: first-claim rules

Built in the database; enforced by unique indexes, so two simultaneous registrations cannot both succeed.

1. **Who can register:** the owner of an approved partner. Members (read-only scope) cannot. A pending, rejected or suspended partner cannot.
2. **What counts as the same prospect:** an active registration conflicts when the normalized **website domain** or the normalized **business phone** matches (domain: lower-case, no scheme, no `www.`, no path or port; phone: digits only, at least 7). At least one of the two is required. Company name is never a key.
3. **Active means** `pending` or `approved`. Both block everyone else, including the same partner registering twice.
4. **First claim wins.** The earlier registration holds; the later attempt gets one generic `conflict` answer that never names the other partner or the registration.
5. **Review:** staff approve or reject each registration (`staff_review_partner_deal`). Approval **requires an explicit future expiry date**; there is no default term. Rejection requires a written reason of at least 10 characters.
6. **Release:** a claim is released when it is rejected, withdrawn by its partner, or expired. Expiry is applied by `partner_deals_expire_due()`; until it runs, an ended term still blocks. No scheduler is created by this change: TODO(owner) decide who runs it and how often.
7. **Audit:** every registration, refusal, approval, rejection, withdrawal and expiry is written to an append-only events table. Partners see only their own.
8. **Data kept about the prospect:** company, domain, business phone, optional trade, postal code and a short note. No contact person. TODO(counsel): legal basis and retention.

**Known limits (reported, not hidden)**
- Near-duplicates are not caught: a prospect with two domains, or a different phone, can be registered twice. Staff must check at review.
- A **pending** registration that nobody reviews blocks the prospect indefinitely. TODO(owner): review time target and who is on duty.
- Suspending a partner does **not** release its open registrations. PROPOSED: staff reject them with a reason when suspending. TODO(owner): confirm.
- No portal screen exists yet for partners or staff; the functions are callable but there is no UI.
- No notifications are sent.

## 3. Territory overlap

| Case | Rule | Status |
|---|---|---|
| Two partners, same prospect | Deal registration, section 2 | Built |
| Partner vs geography | The program offers **no partner territory exclusivity**. A partner's postal code on a registration is information for staff, not a reservation | Built (nothing to enforce) |
| Prospect sits in a ZIP where a Vireek customer holds trade exclusivity | PROPOSED: at review, staff check the area with the territory tools before approving. Nothing calls them automatically; `territory_lead_decision` has no caller yet [VERIFY] | PROPOSED |
| A future partner territory product | TODO(owner): decide whether one will exist. It would need its own design; do not reuse `territory_exclusivities` for it | Open |

## 4. Direct versus partner

PROPOSED decision table. Staff apply it at review and record the reason in the rejection text.

| Situation | Who holds it | Staff action |
|---|---|---|
| Prospect is already a Vireek customer | Vireek (direct) | Reject: existing customer |
| Prospect was already in a documented direct sales conversation before the registration | Vireek, if dated evidence exists. TODO(owner): what counts as evidence and how far back | Reject with the evidence date |
| Prospect registered by a partner, then contacts Vireek directly | The registering partner while the claim is active | Route the lead to the partner contact. TODO(owner): confirm |
| Prospect signs up through **another** partner's link while a claim is active | Open. Code does not link the two | Staff decide case by case. TODO(owner): rule. TODO(counsel): wording |
| Prospect signs up directly after the claim expired or was released | Vireek (direct) | No partner credit |
| Reseller or white-label partner overlaps an affiliate or agency claim | By contract | TODO(counsel), TODO(owner) |

## 5. Escalation

Targets are TODO(owner); none exists in the repo (`RUNBOOK.md` lists support SLAs as a gap).

| Level | Who | When | Target |
|---|---|---|---|
| 1 | Partner support queue | Conflict message, review question, release request | TODO(owner) |
| 2 | Program owner (TBD) | Disputed claim, partner disagrees with a rejection | TODO(owner) |
| 3 | Founder | Repeated conflicts, a strategic account, any change to commercial terms | TODO(owner) |

Evidence to attach to every escalation: registration id, dates, the events trail, and the staff reason. The decision and its reason are recorded by staff in the registration's review reason. Appeal rules: TODO(owner).

## 6. Commercial terms to supply

| Term | Note |
|---|---|
| Protection period length | Set per approval; no default exists |
| Extension or renewal of a claim | TODO(owner) |
| Commission on a registered deal that signs up through another route | TODO(owner), TODO(counsel). Commission code is unchanged |
| Tie-break when two partners claim at once | Database order decides; TODO(owner) confirm it is acceptable |
| Direct sales activity on a registered prospect | TODO(owner) |
| Effect of suspension or termination on open claims | TODO(owner), TODO(counsel) |
| Agreement wording for all of the above | TODO(counsel) |

## 7. Operating

| Task | How |
|---|---|
| Register a deal | `partner_register_deal(company, domain, phone, trade, postal_code, note)` (partner owner) |
| See own registrations | `partner_list_deals()` |
| Withdraw | `partner_withdraw_deal(id)` |
| List and review | `staff_list_partner_deals(status, limit, offset)`, `staff_review_partner_deal(id, 'approve'\|'reject', reason, expires_at)` |
| Release ended terms | `partner_deals_expire_due()` (staff or service role) |
| Verify the rules | `node scripts/db-tests/partner-deal-registration.pglite.mjs` |

## 8. Open decisions

| # | Decision | Needed from |
|---|---|---|
| 1 | Protection period, extension, review time target | Owner |
| 2 | Who runs the expiry sweep, and how often | Engineering, owner |
| 3 | Rule for a signup through another partner's link during an active claim | Owner, counsel |
| 4 | Release open claims on partner suspension (automatic or by staff) | Owner |
| 5 | Direct-conversation evidence standard | Owner |
| 6 | Build the partner and staff screens and notifications | Program owner |
| 7 | Legal basis and retention for prospect data; agreement wording | Counsel |
