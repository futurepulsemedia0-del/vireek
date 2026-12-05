# Safety management: meetings, job hazard analyses, OSHA 300

Migration: `supabase/migrations/20290313000000_safety_management_core.sql`. Tests: `supabase/tests/database/safety_management.test.sql` (pgTAP), `src/lib/safetyManagement/core.test.ts`.
This is a record-keeping aid. It does not decide legal applicability. TODO(counsel) items are listed at the end.

## What already existed
`safety_incidents` (+ events, wellbeing follow-up, attachments, retention) from `20281201000000_site_safety_intelligence.sql`. Because of it, **no `incident_reports` table was added**: OSHA facts live in `safety_incident_osha_records` (1:1 with `safety_incidents.id`). If you want the name `incident_reports` anyway, it can be a view; say so.

## Tables
| Table | Purpose | Who reads | Writes |
|---|---|---|---|
| `safety_meetings` | toolbox talks / meetings / trainings | everyone in the account | `safety_meeting_create/close` (managers) |
| `safety_meeting_attendees` | sign-in rows, first signature time kept | managers: all; technician: own row | `safety_meeting_sign_in` (technician), `safety_meeting_add_attendee` (managers) |
| `job_hazard_analyses` (+ `_items`, `_signoffs`) | JHA per job revision | managers, author, technicians on the job | `jha_save/sign/acknowledge/review/revise` |
| `safety_incident_osha_records` | OSHA 300 columns for an incident | managers only | `safety_osha_set_record` (managers) |
| `safety_export_log` | append-only log of OSHA exports | managers | inside `safety_osha300_rows` |

No client INSERT/UPDATE/DELETE policy exists. Every write is an RPC that re-checks the caller and `get_account_owner_id()`.

## Rules encoded (SQL and `core.ts`, tested on both sides)
- JHA signing needs >= 1 item; each item has hazard, control, control type, risk before and after; residual risk may not exceed the initial risk.
- Residual **extreme** cannot be signed. Residual **high** is signed and flagged for manager review. TODO(owner): confirm this policy.
- Signed JHAs, closed meetings and sign-offs cannot be edited. Change = new revision (`jha_revise`); the old one becomes `superseded`.
- A recordable OSHA case needs name, outcome and injury type; "days away" / "restricted" need >= 1 day. Only `injury` or `threat` incidents can be recordable.
- Export masks privacy cases in the database (name "Privacy Case", job title and description removed), and the CSV builder masks again. Days are capped at 180 per column in the export. [VERIFY]

## OSHA 300 column map [VERIFY against the current official form]
A case no. = `safety_incidents.case_number` · B name · C job title · D date (account timezone) · E where · F description · G death · H days away · I job transfer/restriction · J other recordable · K days away · L days restricted · M1-M6 injury type.
Totals for the 300A summary come from `osha300Totals()`. Hours worked and average headcount are not stored: TODO(owner).
Item 109 can call `safety_osha300_rows(year)` and `buildOsha300Csv()` unchanged.

## Not built (on purpose)
- Forms 300A and 301, electronic submission to OSHA, and the separate confidential employee-name list.
- Roster picker UI for meetings (the RPC `safety_meeting_add_attendee` exists; technicians sign in themselves).
- Translations: the new screens use English text like the sibling safety screens (`SiteSafetyPage`, `TechnicianSafetyPage`).

## Open decisions
- TODO(counsel): does OSHA recordkeeping apply to your customers (industry, size, state plans, non-US customers)? Which cases are recordable? Privacy-case rules? Who may receive the export?
- TODO(counsel): retention. The existing default (`incident_retention_months` = 60 from the incident) may be shorter than the OSHA rule (end of calendar year + 5 years). `safety_osha_set_record` only ever extends `retain_until` to Jan 1 of year+6. [VERIFY]
- TODO(owner): residual-high review policy; whether technicians may start work before review.
- TODO(owner): whether meetings should notify technicians (no notification is sent today).

## How to verify
1. Run the migration, then `supabase test db` (expects 37 passing assertions in `safety_management.test.sql`).
2. As a technician on a job: `/tech/job/<jobId>/jha` fill, save, sign; reopen: fields are locked; "Change it" starts revision 2.
3. As a technician not on the job: the JHA page for that job shows no data and saving is refused.
4. As owner: `/dashboard/safety-report` > Meetings: create, then sign in as a technician at `/tech/safety/meetings`, close the meeting.
5. OSHA tab: mark an injury incident recordable, export the year, open the CSV: privacy case shows "Privacy Case".
