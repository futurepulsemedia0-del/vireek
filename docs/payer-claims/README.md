# Home-warranty payers on jobs

Manual entry on the job (Jobs → job details → "Payer (home warranty)") and CSV import on `/dashboard/payer-claims`. **No payer API is called or claimed.** No company names or export formats are built in: the owner types payer names and maps CSV columns.

- Migration: `supabase/migrations/20290312000102_job_payer_claims.sql` (idempotent; adds `jobs.payer_type` default `'customer'`).
- Pure rules: `supabase/functions/_shared/payers/payerEngine.ts`. Tests: `npm run test:scripts:payer-claims`.
- Visibility/writes: owner or team members with `can_view_billing` (amounts are billing data).
- Not the same as `warranty_claims` (manufacturer parts reimbursement); that feature is untouched.

## CSV rules
- Required column: authorization number. Optional: approved amount (US format, e.g. `1,250.00`), claim status (`pending, authorized, invoiced, paid, denied, closed` or their labels), notes, Vireek job ID.
- A row updates a claim only on an exact (payer, authorization number) match. A row creates a claim only with a valid job ID of this account whose job has no claim yet. Everything else is listed as skipped with a reason.
- Preview (dry run) first, then Import. Re-importing the same file changes nothing.
- Limits: 500 rows, 1 MB.

## Manual verification (needs a real Supabase project; NOT executed by the automated tests)
1. Add a payer; add it to a job with authorization + amount; `jobs.payer_type` becomes `home_warranty`. Remove it: back to `customer`.
2. Try status Paid without amount, and Authorized without authorization number: both refused.
3. Import a CSV twice: second run reports everything "unchanged".
4. As a team member without `can_view_billing`: payers/claims are not visible and RPCs refuse.
5. Pass a `job_id` from another account in a CSV row: skipped as "job not found".

## Open decisions
- `TODO(owner)`: which statuses your payers actually use; map them in the CSV or extend the list.
- Matching rows to jobs by customer/address is deliberately not done (wrong matches would attach money to the wrong job).
