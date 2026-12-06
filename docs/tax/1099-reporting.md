# 1099 reporting

Preparation only. **Vireek does not file with the IRS, send forms to recipients, or validate TINs against IRS records.**
Page: `/dashboard/tax-1099` · Edge function: `tax-1099-actions` · Migration: `20290311000002_tax_1099_reporting.sql`

## What is aggregated (per tax year, by payment date)
| Source | Included | Notes |
|---|---|---|
| Vendor bill payments (`ap_bill_payments`) | Non-card methods | Card payments are excluded (processor reports them on 1099-K) |
| Paid pay runs for employees with `employment_type = '1099'` | Gross pay | Box 4 withholding is not derived; exported as 0.00 |
| Outside payments (`tax_manual_payments`) | Non-card methods | For partners, outside checks, cash |
Payees (`tax_payees`) are created by **Sync payees** (vendors + 1099 contractors) or manually. A payee is reported when classification is not a corporation (or "Always report" is set) and the total reaches the threshold.
Processing summary: gross paid card vs bank (ACH) amounts collected through Vireek (payment requests + plan installments), for reconciling with a 1099-K. Informational.

## TIN handling
- Entered in the payee dialog → `tax-1099-actions` validates (9 digits, no impossible patterns), encrypts with **AES-256-GCM** (`TAX_TIN_ENCRYPTION_KEY`, base64 of 32 bytes; ciphertext bound to owner + payee) and stores it in `tax_payee_tins` (no RLS policy, no client grants).
- The UI and all queries only ever see `tin_type` + `tin_last4`. There is no "reveal" endpoint.
- Full TINs leave the system only in the **owner's** "Export with full TINs"; every export and TIN change is written to `tax_1099_audit` (who, when, row count, file SHA-256). Team members with billing access can export masked files only.
- Generate the key: `openssl rand -base64 32` → `supabase secrets set TAX_TIN_ENCRYPTION_KEY=...`. Losing the key makes stored TINs unreadable; back it up in your secret manager. Rotation: not implemented (single `v1` key).

## Export CSV
One row per recipient per form (NEC / MISC). Recipients missing a TIN, address or name are **skipped and listed** instead of exporting bad rows. Columns: see `FILING_COLUMNS` in `supabase/functions/_shared/tax1099/csv.ts`.
TODO(owner): map the column names/order to the header of the IRS IRIS bulk-upload template you use. It was not verified against the current template.

## Fill-in list
| Item | Owner |
|---|---|
| Reporting threshold per year (defaults: ≤2025 $600, ≥2026 $2,000; editable per year in the page) | TODO(counsel) confirm |
| Exemptions beyond "corporation" (e.g. attorneys, medical) — use "Always report" per payee meanwhile | TODO(counsel) |
| Federal withholding (Box 4) / backup withholding amounts | TODO(owner) |
| Payer details required by your filing channel (name, TIN, address) | TODO(owner) |
| Recipient-copy delivery and state filings | TODO(owner) — out of scope |
| W-9 collection request wording / email template | TODO(counsel) |

## Known limits
- Vendors created by team members (not the owner) may not be picked up by Sync payees (vendor rows are owned per user).
- Reversals/voids: payments on voided bills are excluded; refunds from vendors must be entered by adjusting the data in AP.
- Bank (ACH) payments to contractors made outside Vireek must be added as outside payments.

## Verify
`vitest run supabase/functions/_shared/tax1099 src/lib/tax1099.test.ts` · `supabase test db` (`tax_1099.test.sql`) · in the app: Sync payees → open a payee → save a test TIN → export masked (see `****1234`) → export full as owner (see formatted TIN) → confirm rows in `tax_1099_audit`.
