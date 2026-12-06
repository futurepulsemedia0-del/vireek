# Manufacturer warranty claim exports

> Owner: TODO(owner). Code: `src/lib/warrantyManufacturerExport.ts`, `src/components/warranty/`, `supabase/migrations/20290312000100_warranty_manufacturer_exports.sql`.

## What exists and what was added

| Need | Source | Status |
|---|---|---|
| Claim object: job, equipment, failure, parts, labor, registration | Existing `warranty_claims` + `warranty_claim_packet` RPC (reads Warranty Intelligence's `equipment.warranty_expires_at` and warranty registrations) | Reused, not rebuilt |
| Claim status tracking | Existing audited workflow (`warranty_claim_transition`) | Untouched |
| Per-manufacturer CSV/PDF layouts | `warranty_export_profiles` (data) | New. Only generic Vireek layouts ship. |
| Proof of what was sent | `warranty_claim_exports` (append-only, SHA-256 of the file) | New |
| Manufacturer-side status and follow-up dates | `warranty_claim_followups` | New |
| Manufacturer API submission | none | **Not built.** No manufacturer API is documented in this repository. |

## What you must supply

| Item | Owner |
|---|---|
| For each manufacturer you claim with: the exact column list of their claim form or portal upload, and the name/version/link of that document | TODO(owner) |
| Confirmation of which manufacturers accept CSV, PDF or only their own portal | TODO(owner) |
| Any manufacturer API documentation you hold (credentials, endpoints, terms). Without it, no integration is written. | TODO(owner) |
| Whether to send a daily reminder for due follow-ups | TODO(owner) |

## Adding a manufacturer format

1. Open a claim, expand **Manufacturer export and follow-up**, press **Add manufacturer format**.
2. Copy each header exactly as the manufacturer names it and pick the Vireek value that fills it. Mark columns the manufacturer requires as **Required**.
3. Fill in **Where these columns come from**. It is mandatory so nobody has to guess later whose format this is.
4. Choose **One row per part** only if the manufacturer wants one line per part.

Safe behaviour built in: values are never invented (missing facts stay blank and are listed), money is plain decimals (`1234.50`), text that a spreadsheet could run as a formula gets a leading apostrophe, and every download is recorded with its fingerprint.

## Verification checklist

- [ ] A claim with parts: "Generic CSV, one row per part" has one row per part; line totals match the job.
- [ ] A claim without a serial number: the export warns, still downloads, and the history shows "incomplete".
- [ ] A custom profile for one manufacturer appears first for that manufacturer and not for others.
- [ ] A technician (no office role) can read formats but cannot add one or log an export.
- [ ] Add a follow-up with a past date: it is highlighted as due; "Mark done" clears it.
