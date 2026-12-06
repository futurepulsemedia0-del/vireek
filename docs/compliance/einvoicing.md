# E-invoicing (EN 16931): XRechnung, Factur-X, Peppol BIS

Status: **generation + archive implemented, delivery NOT implemented (stub), official schema validation NOT run in CI.**
Code: `src/lib/einvoice/` · Data: `supabase/migrations/20290312000000_einvoicing_foundation.sql` ·
Official check: `scripts/einvoice/validate-official.mjs`.

## What exists
| Profile id | Output | Notes |
|---|---|---|
| `xrechnung-cii` | CII XML, guideline `…xrechnung_3.0` | German public-sector buyers |
| `xrechnung-ubl` | UBL XML, same guideline | |
| `facturx-en16931` | CII XML named `factur-x.xml` | **XML part only.** Embedding into a PDF/A-3 is NOT implemented (needs a PDF/A-3 writer). TODO(owner) |
| `peppol-bis-3` | UBL XML, Peppol BIS Billing 3.0 | |

Pipeline: `assessEInvoiceReadiness()` (missing fields, shown first) → `buildEInvoice()` → `validateDocument()` → serializer.
No XML is returned when anything blocks (never partial output). Every generated file is archived immutably with a
server-computed SHA-256 (`einvoice_documents`); the same XML for the same invoice is stored once.

## Data gaps: what existing invoices do NOT have (shown to the user as "missing fields")
| EN 16931 term | Needed for | Existing source today | Where it is entered now |
|---|---|---|---|
| BT-27/35/37/38/40 seller legal name + address | all | `profiles.company_name` only; no address | `einvoice_seller_profiles` (new) |
| BT-31 seller VAT id | all taxed | `business_regional_settings.tax_id` (reused as fallback) | seller profile may override |
| BT-41/42/43 seller contact | XRechnung | none | seller profile |
| BT-34 seller electronic address | XRechnung, Peppol | none | seller profile |
| BT-84 IBAN (+BIC) | XRechnung, credit transfer | none anywhere in the schema | seller profile |
| BT-50/52/53/55 buyer address + country | all | `customers.address` is free text, no country | `einvoice_buyer_details` (new) |
| BT-48 buyer VAT id | reverse charge, intra-EU | none | buyer details |
| BT-49 buyer electronic address | XRechnung, Peppol | `customer_email` used as scheme `EM` fallback | buyer details |
| BT-10 buyer reference (Leitweg-ID) | XRechnung, Peppol | none | buyer details or per invoice |
| BT-2 issue date | all | `sent_at` / `created_at` (used, **warned as assumed**) | `einvoice_invoice_details.issue_date` |
| BT-151 VAT category, BT-120 reason | invoices without VAT | none (`tax_exempt` boolean only) | invoice details |
| BT-130 unit code | all | none; every line is sent as `C62` (**warned**) | not editable yet |

## Known limits (each is a blocking message, not a silent guess)
- One VAT rate per invoice. Promo-discount invoices (document allowance BG-20). Credit notes (381). Void/draft invoices.
- 2-decimal currencies only. Each line is rounded per EN 16931; if the sum differs from the stored subtotal the invoice is blocked (`rounding_mismatch`).
- Prepayments are not shown (BT-113 = 0): the e-invoice represents the invoice as issued.
- `validateDocument()` implements a **subset** of BR / BR-CO / BR-DE / PEPPOL rules. It is not the official Schematron.

## Official validation (TODO(owner))
1. Download, from the publishers, the UN/CEFACT CII D16B XSD, the OASIS UBL 2.1 Invoice XSD and the KoSIT validator with the current XRechnung configuration. Place them under `vendor/einvoice/` (do not commit if licences disallow).
2. `node scripts/einvoice/validate-official.mjs out.xml xrechnung-cii` (XSD via `xmllint`). Then run the KoSIT validator for Schematron.
3. Record version numbers of the artefacts used here: TODO(owner).
The XSD element order was written from the schema sequences but has **not** been checked against the official files in this repo's environment.

## Delivery (stub)
`EInvoiceProvider` (`provider.ts`) is the adapter contract. `stubProvider` always returns `not_configured`; nothing is sent.
Choose a Peppol access point / certified platform: TODO(owner). Webhook/results must write `sent|accepted|rejected` with the
service role (`einvoice_set_delivery_status`); browser sessions can only record `not_configured|failed`.

## Legal / business decisions (TODO(counsel), TODO(owner))
- Which countries/dates make e-invoicing mandatory for Vireek customers. `eInvoicingStatus()` in `packDocuments.ts` is informational and says to verify dates.
- Archive retention vs. erasure for `einvoice_documents`.
- France: a certified platform is required; direct generation is not a substitute. Factur-X needs the PDF/A-3 step.
- Whether Vireek is the issuer or only a tool (who is responsible for each invoice's content).
