# Dual approval for sensitive staff operations

Migration: `supabase/migrations/20290313000000_approval_requests.sql`. Tests: `supabase/tests/database/approval_requests.test.sql` (pgTAP),
`supabase/functions/_shared/approvals/*.test.ts` (vitest). Endpoint: `supabase/functions/approval-requests`.
This is about **Vireek staff**. The customer-side rule (requester ≠ approver for a tenant's own approvals) is `maker-checker.md`.

## Flow
1. Staff A asks: `POST approval-requests {action:"create", approvalAction, targetType, targetId, params, reason}` (reason 15–500 chars).
2. Staff B decides: `{action:"decide", id, approve, note?}`. A cannot decide their own request (the RPC raises; a CHECK and a trigger refuse it too).
3. A runs the operation. It calls `requireApproval()`, which atomically spends the approval (single use, only the requester, exact action + target + params, not expired).
4. Everything is in `approval_events` (append-only). Refusals are recorded as `denied`.

## Enforcement switch (default OFF: nothing changes until you flip it)
```sql
UPDATE public.approval_policies SET enforced = true WHERE action = 'impersonation_grant';   -- audited as policy_changed
```
Request lifetime: `approval_policies.ttl_minutes` (defaults: 60 for `impersonation_grant`, 1440 for the others; a decision for you).

## Inventory
| Action | Status | Where |
|---|---|---|
| `impersonation_grant` | Wired | `staff-impersonate`, before the session row exists. Params `{minutes}` |
| `account_erasure` | Wired | `dsar-non-customer` `process` when kind = delete. Params `{kind}` |
| `plan_override` | Wired | DB trigger on `account_module_entitlements` (staff JWT, `source='override'`, `state<>'off'`). Revoking is not gated. Params: module, state, source, expiry date |
| `data_export` | Follow-up | Customer exports are self-service (`export-run`, `tenant-export`, `sidecar-full-export`); gate a STAFF-run export if one exists or is added |
| `provider_key_change` | Follow-up | No staff-driven path found (`provider-credentials-backfill` is cron). Params must carry a fingerprint, never the key (`assertSafeParams` blocks key/secret/token names) |

## Known limits
- Writes without a staff JWT (service role, cron) are not gated by the plan-override trigger.
- A consumed approval is spent even if the operation then fails: ask again.
- No approval inbox UI yet (use the endpoint). Add one before turning an action on.
- Expired rows are marked lazily; call `approval_sweep_expired()` from a cron (not scheduled here).
- Turning enforcement off is audited but not itself dual-approved.
