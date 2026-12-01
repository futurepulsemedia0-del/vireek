# Telemarketing registration and bond tracker

Owner: TODO(owner) (compliance lead). Status: **DRAFT engineering record. Not legal advice. No statement here says which state requires what.**

Markers: **[COUNSEL]** = a legal conclusion counsel must make. **[VERIFY]** = a fact not yet confirmed against a primary source.

## Where it lives

| What | Where |
|---|---|
| Staff view (table, filters, edit, reminders) | `/staff/telemarketing-registrations` (`src/pages/StaffTelemarketingRegistrationsPage.tsx`) |
| Data (one row per US state + DC, staff-only RLS) | `public.telemarketing_registrations` (`supabase/migrations/20290312000000_telemarketing_registrations.sql`) |
| Reminder rules (pure, tested) | `src/lib/telemarketingRegistrations.ts` |
| Reminder list for a scheduled job | SQL function `public.telemarketing_registrations_due(date)` |
| Weekly "review is due" issue | entry `us-state-telemarketing-registration` in `docs/compliance/regulatory-calendar.json` |

Every row starts as `requirement = unknown`, `responsible_party = undetermined`, `status = not_assessed`. The tracker never fills these in by itself.

## What each field means

| Field | Allowed values | Who fills it |
|---|---|---|
| Requirement | unknown, none, registration, bond, registration and bond | counsel **[COUNSEL]** |
| Responsible party | undetermined, Vireek, customer, shared | counsel + owner **[COUNSEL]** |
| Status | not assessed, not required, required (not started), in progress, active, lapsed | owner |
| Registration number, effective / expiry dates | as printed on the state document | owner |
| Bond amount, bond expiry | as printed on the surety document | owner |
| Remind N days before expiry | 1 to 365, default 60 (a setting, not a legal period) | owner |
| Legal basis | citation text supplied by counsel | counsel |
| Counsel reviewed on | date of counsel's written answer | counsel |

Database rules: "not required" needs requirement "none"; "required / in progress / active / lapsed" need a requirement other than "none" or "unknown". The UI also asks for a registration number on an active registration.

## Reminder rules (what the page and the SQL function do)

| Level | When |
|---|---|
| Overdue | active, and the earlier of registration expiry and bond expiry is in the past |
| Lapsed | status set to lapsed |
| Due soon | active, expiry within the row's reminder window |
| Needs owner decision | required / in progress, responsible party still undetermined |
| Expiry date missing | active, no expiry date entered |
| Not assessed | status not assessed |

Dates are compared as UTC calendar days. The page and the weekly calendar issue are the reminder channels shipped here. **Nothing sends an email or Slack message to staff.** TODO(owner): choose a channel and schedule `telemarketing_registrations_due()` (for example from the existing notification router).

## What the owner must supply

1. TODO(counsel): for each state, whether a registration and/or bond is required for Vireek's calling features (outbound dialer, speed-to-lead, follow-up agent), and the citation.
2. TODO(counsel): who must hold it when a customer's number or business is the caller: Vireek, the customer, or both.
3. TODO(owner): registration numbers, effective and expiry dates, bond amounts and surety, and the person responsible for each renewal.
4. TODO(owner): the reminder channel and the person who receives it.
5. TODO(owner): confirm the owner of `@OWNER_COMPLIANCE` in the regulatory calendar.

## Counsel question template (one block per state)

| State | Registration required? | Bond required? | Responsible party | Exemptions that may apply | Renewal period | Basis | Answered on |
|---|---|---|---|---|---|---|---|
| TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) | TODO(counsel) |

## How to verify

1. Apply the migration to a non-production database. Expect 51 rows, all `not_assessed`.
2. As a non-staff user, `select * from telemarketing_registrations` returns no rows; an `insert` or `update` is rejected.
3. As staff, open `/staff/telemarketing-registrations`, edit one state to "Active" with an expiry 30 days out: it appears under Reminders as "Due soon".
4. `select * from telemarketing_registrations_due();` lists the same state.
5. `npm run compliance:calendar` passes with the new entry.

## Open decisions

- Reminder channel (see above).
- Whether territories (PR, GU, ...) are needed: the table accepts any two-letter code; the page shows the bare code when it has no state name.
