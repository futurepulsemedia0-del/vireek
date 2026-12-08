# Contract lifecycle (Vireek <-> customer agreements)

Staff-only register at `/staff/contracts`. It stores the already-signed PDF and the metadata staff copy from it.
It does **not** sign anything (no e-signature) and does **not** interpret contract text.

## What is stored
| Item | Where |
|---|---|
| Agreement (type MSA / DPA / Order Form, parties, effective date, term end, auto-renew, renewal term, notice days, reminder lead) | `vireek_contracts` |
| Signed PDF, one row per version (immutable) | bucket `vireek-contracts` (private) + `vireek_contract_versions` |
| Commitments the agreement creates | `vireek_contract_commitment_links` |
| Reminder dedupe | `vireek_contract_reminder_log` |

## How the dates work
- Auto-renew agreement: the deadline is `term_end_on - notice_days` (the last day to give notice of non-renewal).
- Fixed-term agreement: the deadline is `term_end_on`.
- States: `ok`, `notice_soon` / `expiring_soon` (within the reminder lead), `notice_passed`, `expired`, plus data gaps
  `no_term_end`, `needs_notice`, `term_stale`. Gaps are shown in the UI and never e-mailed.
- After a renewal happens, staff update `term_end_on`; the new deadline produces new reminders.
- An agreement cannot be marked active until a signed PDF is uploaded.

## Reminders
`vireek-contract-reminders` (edge function) claims reminders atomically and e-mails one digest to staff. Each
(contract, kind, deadline) is sent once. Schedule it daily from your scheduler. TODO(owner): choose the time.

## What the owner must supply
- TODO(owner): Vireek contracting entity name(s) as they appear in signed documents.
- TODO(owner): the real notice periods, terms and dates, entered from each signed document (nothing is pre-filled).
- TODO(owner): the commitments register (prompt 34). It is not in this repository snapshot, so links store the commitment id
  as typed (no foreign key). Add the FK once the register exists.
- TODO(owner): who receives the reminder e-mails (today: every user with `profiles.is_staff = true`, max 20) and the schedule.
- TODO(counsel): retention period for signed agreements, and whether any customer needs read access to their own copy.
- TODO(counsel): whether the 25 MiB upload limit and PDF-only rule fit your contract practice (a limit chosen by engineering).

## Known limits
- The database cannot read the PDF. SHA-256 and size are computed in the browser; the RPC checks that the object exists and
  that its size matches. The `%PDF-` header check is client-side.
- Rows are never deleted (agreements, versions). A wrong commitment link can be removed; the audit row stays.
- Audit rows go to `staff_audit_log` with ids and enums only (no names, file names or notes).
