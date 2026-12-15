# Voice tool `lookup_customer` — returning-caller context

Engine: `supabase/functions/_shared/customer-lookup/` (`lookupCustomer.ts` pure logic, `supabasePorts.ts` adapter).
Wiring: `supabase/functions/vapi-webhook/index.ts` → `toolLookupCustomer`; pre-call context in `buildCallerContextVariable`.
Gate (unchanged): `_shared/voice-security/toolPolicy.ts` — `sensitive_read`, step-up required, caller-bound phone,
unverified callers get the fixed "minimal" answer and never reach this code.

## Data path
1. `identity_lookup` RPC → identity band. Records are bound to the customer id only for band `high`, no conflict, no runner-up within 15 points.
2. `customer_lookup_records(p_owner, p_phone, p_customer_id)` (migration `20290404000000`): one tenant-scoped call returning customers,
   calls, jobs, memberships, equipment, an offerable plan and `business_profile.timezone`.
   Phone match = `dup_norm_phone` (last 10 digits) on expression indexes. Soft-deleted jobs/customers and merged customers are excluded.
3. Fallback: per-table queries over a bounded set of stored phone formats (RPC missing/failing/malformed, or `LOOKUP_CUSTOMER_RPC=off`).

## Rules enforced by the engine
- Two live customers with the same number and no identity → equipment is never shown.
- Upcoming appointments (future, status scheduled/en_route/in_progress) are reported separately from the most recent job.
- Warranty (`date`) is valid through its last calendar day in the business time zone (UTC when unset).
- Caller-authored text (call summary, names, notes, contract reference) goes through `neutralizeUntrusted`; flagged text is dropped.
- Failed optional sections (memberships, equipment) are skipped, never reported as "none". Unreadable calls/jobs → fixed unavailable message.
- Output capped at 1800 characters. `logEvent("lookup_customer_result")` carries counts and labels only (no phone, name or text).

## Operations
- Kill switch: set edge-function secret `LOOKUP_CUSTOMER_RPC=off` → fallback queries only. Redeploy not required beyond secret propagation.
- Rollback: drop the function and indexes (see the rollback block in the migration); the edge code keeps working through the fallback.
- Tests: `npx vitest run supabase/functions/_shared/customer-lookup`, `supabase test db` (`customer_lookup_records.test.sql`).
- Known limits: `dup_norm_phone` collides across countries with identical last 10 digits (same trade-off as identity resolution);
  `customer_memory` is still keyed by the exact caller number (written and read with the same Vapi value).
