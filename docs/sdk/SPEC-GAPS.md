# OpenAPI completeness audit (input for the Python/Go SDKs)

Run: `node scripts/gen-sdks.mjs audit`. Blocking gaps fail the run; warnings are listed below.

## Found while building the SDKs
- **Fixed by regenerating:** at the time of the audit `public/openapi.json` and `packages/sdk/src/index.ts` were out of date versus
  `supabase/functions/api-v1/contract.ts` (no `Error.code`/`doc_url`/`request_id`, no `webhooks`, no filter/`fields` parameters,
  `custom_data` missing on Lead). `npm run openapi:generate && node scripts/gen-sdk.mjs generate` fixes it; `openapi:check` now guards it.

## Open gaps (not fixable in the SDKs)
| Gap | Effect on SDKs | Suggested owner action |
|---|---|---|
| Read-only API (6 GET operations) | No create/update/delete, no idempotency keys | TODO(owner): decide if write endpoints are planned |
| Money as JSON `number` (`Job.invoice_amount`) | Float in Python/Go; exact cents not guaranteed | TODO(owner): integer cents in a future API version |
| Filters / `fields` need the `public_api_v2` entitlement and are ignored otherwise | Parameters exist in the SDK, silently no-op without it | Document in plan pages |
| Webhook payloads only as a generic envelope (`data` = full row) | No typed webhook events in the SDKs | Add per-event schemas to the contract |
| Sparse `fields=` responses omit required fields | Python gives `None`, Go gives zero values/nil | Consider separate sparse schemas |
