# Call dispositions

One outcome per call (`call_dispositions`, unique on `call_id`): booked, quoted, existing_customer_issue,
no_answer, vendor, wrong_number, spam. Quoted, existing customer issue and no answer require a linked follow-up task.

## Who writes what

| Writer | Path | Guarantees |
|---|---|---|
| Staff (any account member) | RPC `set_call_disposition` | Row and task in one transaction; one task per call (an open linked task is edited in place); assignee must be the owner or an active team member; audit row `call_disposition.set`. |
| AI (deterministic, no LLM) | `autoTagCallDisposition` -> RPC `auto_tag_call_disposition` (service_role only) | spam, booked, no_answer only; task first, then row, in one transaction; never overwrites an existing row; gated by flag `call_disposition_auto_tag`. |
| Direct table writes | RLS + trigger `call_dispositions_before_write` | A client can never set `source = 'ai'`, `ai_outcome`, `ai_confidence`; `set_by` is stamped from `auth.uid()`; the follow-up rule applies to every client write. |

`ai_outcome` / `ai_confidence` are written once by the AI path and feed the "staff agreed with the AI" metric in
`call_disposition_summary`.

## Kill switch

Flag `call_disposition_auto_tag` (kind ops, seeded ON). Off (global or tenant override) stops auto-tagging before
any read or write. Staff tagging is unaffected. A missing flag row evaluates to OFF; an evaluation error keeps tagging on.

Drill: set the flag off for one tenant in the staff flag console, end a test call, confirm no row appears and
nothing is logged as a failure; set it back on and end another call.

## Deploy order

1. `20290404000000_call_dispositions_hardening.sql`
2. `20290404000100_call_disposition_auto_tag_flag.sql`
3. Edge functions (`vapi-webhook` bundles `_shared/call-dispositions/autoDisposition.ts`)
4. Frontend

## Rollback

Re-apply the function bodies from `20271021000000_call_dispositions.sql` (`CREATE OR REPLACE`), drop
`trigger_call_dispositions_after_delete`, `call_dispositions_after_delete()`, `call_disposition_is_account_member(uuid)`
and `auto_tag_call_disposition(...)`, delete the flag row. No data changes are involved.

## Audit and privacy

`audit_log` actions: `call_disposition.set`, `call_disposition.deleted` (direct deletes only; cascades are skipped).
Metadata holds ids and outcomes, never the note or task text. Rows carry `user_id` and are removed by `erase_user_rows`;
the table is listed in the tenant export coverage.

## Tests

- `supabase/tests/database/call_dispositions.test.sql` (RLS/trigger/RPC behaviour, audit, AI RPC permissions)
- `supabase/functions/_shared/call-dispositions/autoDisposition.test.ts`
- `src/lib/callDisposition.test.ts`, `src/components/call-dispositions/*.test.tsx`
- `src/i18n/callDispositionsLocales.test.ts` (9 locales, key and placeholder parity)

## Not exposed

Dispositions are not part of public API v1/v2, the SDK or MCP write tools. Adding a write tool means going through
the human-approval path of the agent actions; there was no consumer to justify it.
