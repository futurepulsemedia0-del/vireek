# Design-partner programme

Owner: `TODO(owner)` · Status: **template — no partners recruited, no commitments made** · Last reviewed: `TODO(owner)`

Design partners are customers (or prospects) who get early access to unreleased features and, in return, give regular, structured feedback. This page is the policy to fill in. The register and the access mechanism are in code:

| Piece | Where |
|---|---|
| Register, grants, audit | `supabase/migrations/20290312000101_design_partners.sql` (tables `design_partners`, `design_partner_flag_grants`, `design_partner_audit`) |
| Access to unreleased features | a per-tenant `on` override in the feature-flag system, see [FEATURE_FLAGS.md](../FEATURE_FLAGS.md) → "Design-partner access" |
| Staff screen | `/staff/design-partners` — `src/pages/admin/DesignPartnersPage.tsx`, `src/components/staff/DesignPartner*.tsx`; logic in `src/lib/designPartners.ts` |
| DB tests | `supabase/tests/database/design_partners.test.sql` (pgTAP) |
| Static guard for this page | `scripts/product/design-partners.test.mjs` |

Anything marked `TODO(owner)` is a business decision we have not made. `TODO(counsel)` needs legal review before it is used. Do not fill either with a guess.

## 1. Purpose

Learn from real customers before a feature is final. A design partner is not a pilot customer (pilots measure results; see `/staff/pilots`) and not a beta tester who only wants early access. Write the one-sentence goal here: `TODO(owner)`.

## 2. Selection

Choose by criteria, record the reason, decline by default.

| Criterion | Rule | Value |
|---|---|---|
| Fit with the area being built | Does the partner do the job the feature is for, regularly? | `TODO(owner)` |
| Willingness to give feedback | Will name a contact and keep the cadence in §4 | `TODO(owner)` |
| Mix | Avoid a panel of one trade, one size or one region | `TODO(owner)` |
| Conflicts | Not a competitor, not an employee, no unresolved billing or support dispute | `TODO(owner)` |
| Capacity | Maximum number of active partners at once | `TODO(owner)` |
| Who decides | Role that approves a partner | `TODO(owner)` |

Register every candidate in `design_partners` with `status = 'prospect'`. Move to `invited` when asked, and to `active` only when a tenant is linked and `agreement_status = 'signed'` (the database refuses otherwise).

## 3. Commitments

Both sides' commitments are written in the agreement, not here. Draft agreement: `TODO(counsel)`. Store only a pointer (`agreement_ref`), never the agreement text or signatures in the register.

| Topic | From Vireek | From the partner |
|---|---|---|
| Access | Named features through flags; no promise of general availability or a release date | Use it on real work where safe |
| Feedback | Respond to feedback within `TODO(owner)` | Keep the cadence in §4 |
| Stability | Early features may change or be removed; say how much notice `TODO(owner)` | Accept that |
| Confidentiality | `TODO(counsel)` | `TODO(counsel)` |
| Data and consent for quotes, case studies, recordings | `TODO(counsel)` — never reuse feedback publicly without recorded consent | `TODO(counsel)` |
| Support | Channel and response expectation `TODO(owner)` | |
| Fees / pricing during the programme | `TODO(owner)`, `TODO(counsel)` | |

## 4. Feedback cadence

`design_partners.feedback_cadence` is one of `weekly`, `biweekly`, `monthly`, `quarterly`, `ad_hoc`. The right default is `TODO(owner)`; the column defaults to `ad_hoc` so nothing is promised by accident.

| Touchpoint | Frequency | Who | Output |
|---|---|---|---|
| Feedback call | per cadence | `TODO(owner)` | notes in the research repository (see [user-research-program.md](../research/user-research-program.md)) |
| Async check-in | `TODO(owner)` | `TODO(owner)` | |
| Programme review | `TODO(owner)` | `TODO(owner)` | keep, pause, graduate or end each partner |

After each touchpoint set `last_feedback_on` and `next_feedback_due_on`. A partner is shown as overdue when it is `active` and `next_feedback_due_on` is in the past (`staff_list_design_partners().feedback_overdue`).

## 5. Perks

`TODO(owner)` — decide and list them. Examples to consider, none of them promised: extended support, a say in the roadmap, discounts. Any money, credit or gift needs `TODO(counsel)` first (tax and gift rules differ by country). The database stores no perks.

## 6. Lifecycle

```
prospect → invited → active ⇄ paused → graduated | ended
```

| Status | Meaning | Flag access |
|---|---|---|
| `prospect` | Considering; no account required | none |
| `invited` | Asked, awaiting agreement | none |
| `active` | Signed agreement, tenant linked | grants allowed |
| `paused` | Temporarily not participating | **all programme grants removed** |
| `graduated` | Feature shipped, relationship continues as a normal customer | removed |
| `ended` | Programme finished or stopped | removed |

Leaving `active`, or deleting the row, removes every override the programme created, automatically. Reactivating does **not** bring grants back; grant again on purpose. When a feature ships to everyone, remove the flag per [FEATURE_FLAGS.md](../FEATURE_FLAGS.md) lifecycle.

## 7. Operating the access hook (staff)

Use the staff screen at `/staff/design-partners` (`DesignPartnersPage`): register partners, set cadence and feedback dates, grant and revoke flags, read the history. The same actions are available as SQL RPCs:

| Task | Call |
|---|---|
| See partners | `select * from staff_list_design_partners();` |
| Give a partner a flag | `select staff_grant_design_partner_flag('<partner id>', '<flag id>');` |
| Take it back | `select staff_revoke_design_partner_flag('<partner id>', '<flag id>');` |
| See what a partner has | `select * from staff_list_design_partner_flags('<partner id>');` |
| History | `select * from staff_list_design_partner_audit('<partner id>');` |

Grants are refused when: the partner is not `active` or has no tenant; the flag is `high` or `critical` risk (use the two-person flow); the tenant already has a manual override for that flag (clear it in `/staff/feature-flags` first). A flag whose master switch is off stays off for partners.

## 8. Data handling

- The register holds a business label (`display_name`), segment, status and dates. **No personal names, emails, phone numbers or customer data** in `display_name` or `notes`. Contact details stay in the CRM or support tool `TODO(owner): name it`.
- Free-text `notes` are not copied into the audit trail; only "notes changed" is.
- Access is staff only (RLS + RPC checks). Customers cannot see that a programme exists or who is in it.
- Retention of partner records after `ended`: `TODO(counsel)`.

## 9. What the owner must supply

- [ ] Programme goal, selection thresholds, maximum partners, approver (§1–2)
- [ ] Agreement text and confidentiality terms (`TODO(counsel)`)
- [ ] Response and notice commitments (§3)
- [ ] Default cadence and touchpoint owners (§4)
- [ ] Perks, if any (§5)
- [ ] Where contact details live (§8) and retention (`TODO(counsel)`)
