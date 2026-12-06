# Outbound DLP (exports, reports, AI replies)

Scans what leaves a tenant's account for **card numbers, SSN/ITIN, other ID numbers and secrets**, then allows, masks, blocks or just audits it. Per tenant, per surface, per category. Settings: **Dashboard → Data protection** (`/dashboard/data-protection`, owner only).

## Where it runs
| Surface | Code | Behaviour on `block` |
|---|---|---|
| Exports | `export-run` → `runJob`, before `buildExportFile` | job fails with a plain message; no file is written |
| Reports | `scheduled-reports-run` (rows, before email + CSV), `executive-report-run` (metrics + commentary, before PDF/store) | scheduled run fails and nothing is sent; executive generation throws |
| AI replies | `ai-core/guardrails.ts` (`runOutputGuardrails`) and `ai-core/index.ts` (streaming via `dlp/replyStream.ts`, after rehydration) | reply replaced by a short notice; stream stops |

Not covered (by design or not yet): `tenant-export` (full data-portability export: the customer's right to their own data, so it is not filtered), `bi-export-run` / `biRunner.ts` (incremental CSV parts to the customer's own warehouse; blocking mid-run would corrupt watermarks: needs a design decision), client-side CSV downloads in the browser, inbound AI prompts, voice transcripts, email/SMS content sent by other functions.

## Defaults (no row = these; a failed lookup also = these)
Exports: card **block**, secret **block**, SSN/ID **audit** (payroll needs them). Reports and AI: everything **mask**. AI always shows `[redacted]`; reports/exports keep the last 4 characters of card/ID unless the tenant picks "hide everything"; secrets are always fully hidden.

## Detection (validated, not just pattern-shaped)
Cards: Luhn + issuer prefix + length, tolerant of spaces/dashes, found inside digit chains so neighbouring numbers do not hide them. SSN/ITIN: area/group/serial rules; nine bare digits only with a label. IBAN: country length + mod-97. Canadian SIN: label + Luhn. UK NINO: prefix/suffix rules. Secrets: provider formats (AWS, GitHub, Stripe live/webhook, Slack, Google, OpenAI/Anthropic, SendGrid, Twilio, private-key blocks, structurally valid JWT, DB URLs with password) and generic `key = value` only with entropy and placeholder checks. Known non-secrets are ignored (Stripe publishable keys, AWS docs example key).

## Audit
`audit_log` actions `dlp_blocked`, `dlp_masked`, `dlp_detected`, and `dlp_policy_updated` (previous + current policy). Metadata holds surface, source, counts by type and (exports/reports) row + column positions. **Never the matched value.**

## Limits to know
- Pattern DLP cannot see a card number written in words, split across table cells, or inside images/PDF attachments.
- Streamed AI text already shown cannot be recalled; the filter holds back ~96 characters (and unfinished tokens) to avoid that.
- A saved policy takes effect within 60 s in a warm function instance (in-memory cache).
- A tenant may legitimately switch checks off; that is audited, and the page warns first.
- `ai-core/index.ts` in the uploaded ZIP does not parse on its own (spliced `routeChat(...)` call in `askVireekAi`); verify your real file.

## Tests
`npx vitest run supabase/functions/_shared/dlp supabase/functions/_shared/ai-core/guardrails.test.ts src/lib/dlpApi.test.ts src/i18n/dlpKeys.test.ts src/pages/DlpSettingsPage.test.tsx` and `node scripts/db-tests/dlp.pglite.mjs`.

## Open decisions
- TODO(owner): approve the defaults above (esp. exports: SSN/ID audit-only).
- TODO(owner): BI delivery (`biRunner.ts`): block, mask or leave out.
- TODO(owner): translations for de/es/fr/ar (en + fa shipped).
- TODO(counsel): retention period for `dlp_*` audit rows; whether detection counts are personal data in your jurisdictions.
