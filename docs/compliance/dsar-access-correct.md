# DSAR: access (export) and correct for verified account owners

Status: implemented in code, **not yet run against production**. Not legal advice.
Migration: `supabase/migrations/20290312000100_dsar_access_correct.sql`. Edge function: `supabase/functions/dsar-fulfill`.

## Flow
1. `/data-request` -> `dsar-request` (unchanged): one-time code proves control of the inbox, due date = verification + 30 days.
2. On verification `planVerifiedRequest()` decides the identity level. **Only** when the verified address is also the account owner's profile email is `identity_assurance = email_code+account_email_match` stored. The database refuses to release data or apply a correction without it.
3. **Access** (owner): status `fulfilment_state = queued`, `dsar-fulfill` builds `vireek-dsar-access/1` (README, manifest, `data/<table>.json` + `.csv`), stores it in `dsar-exports-<region>` of the tenant's own region, emails a signed link. Request becomes `completed`. A region without a provisioned plane, a bundle over the limits, or repeated failures end in `manual_required`; nothing is ever sent to another region or truncated.
4. **Correct** (owner): staff review, then `action: correct` per field. Only fields in `dsar_correctable_fields` (mirrored in `dsarCorrection.ts`), only rows the owner owns, validated, idempotent by key, old and new value stored in `dsar_corrections`, audit entry without values. Then `action: close`.
5. Not an account owner: unchanged (`dsar-non-customer`, controller referrals).

## Status and SLA
`dsar_events` is an append-only timeline written by triggers; `dsar_sla_overview` shows `days_remaining` and `on_track | due_soon (5 days) | overdue | closed`.

## Staff API (`dsar-fulfill`, staff JWT)
`list`, `correct`, `close` (rejection needs `note` and a `message` the requester will see), `requeue`, `resend_link`. Internal/cron (service key): `export`, `process_queue`, `purge`.

## Must be decided / supplied by the owner (TODO(owner))
* Retention of `dsar_corrections` (holds old and new personal values; no purge job exists).
* Export link lifetime (`EXPORT_LINK_TTL_HOURS = 72`) and file retention (`EXPORT_RETENTION_DAYS = 7`) in `dsarExport.ts`.
* Whether the 5-day "due soon" threshold and the 5-attempt limit fit your process.
* Counsel: scope of an access response for an account owner (customer records they control vs. their own data), sealed fields (counted in the manifest, not decrypted), any extension/refusal wording.
* Scheduling `process_queue` (e.g. every 10 minutes) and `purge` (daily) with the service key: no scheduler exists in this repo.
