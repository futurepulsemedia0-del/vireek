# Feature flags

Pure logic and types: `src/lib/featureFlags.ts` (+ `featureFlags.test.ts`) · data access: `src/lib/featureFlagsApi.ts` · React hook: `src/hooks/useFeatureFlag.ts` · staff UI: `src/components/staff/FlagDetailPanel.tsx`, `src/pages/admin/PilotManagementPage.tsx`.

## Model
- Table `feature_flags` (key, name, description, `enabled`, `rollout_pct`) plus per-tenant overrides (`on` / `off` / inherit). Staff-only RPCs: `staff_list_feature_flags`, `staff_list_flag_overrides`, `staff_set_flag_override`, `staff_search_tenants`, `staff_list_flag_audit` (every change is audited).
- Tenants read their effective flags through `get_my_feature_flags()`.
- Key format: `/^[a-z][a-z0-9_]{1,62}[a-z0-9]$/` (`FLAG_KEY_RE`).
- Client cache: one shared store per tab, TTL 5 minutes (`FLAG_CACHE_TTL_MS`), refreshed when the tab regains focus.

## Use in code
```tsx
const showNew = useFeatureFlag('my_new_feature');                 // boolean; second argument = fallback while not ready
const { isEnabled, ready } = useFeatureFlags();                    // several keys, or when you need `ready`
if (ready && isEnabled('my_new_feature')) { /* ... */ }
```
Always design the **off** state to be the safe, current behaviour. Flags are client-visible: never use one as the only guard for a sensitive server action — enforce on the server/RLS as well. Known flag in docs: `data_residency_ui` (default off, see `docs/compliance/adr-0001-data-residency.md`).
## Design-partner access
Early access for design partners reuses the per-tenant override above; there is no second evaluation path. `staff_grant_design_partner_flag(partner_id, flag_id)` writes an `on` override whose note is `design-partner:<partner id>`, so it appears in the normal flag audit (`override_set` / `override_clear`). Rules enforced in SQL: the partner must be `active` and linked to a tenant; `high`/`critical` flags are refused (two-person flow); an existing manual override is never overwritten; revoke only removes overrides carrying that marker; leaving `active` or deleting the partner removes all of them. An `on` override bypasses rollout %, plan, role and region targeting, but not the master switch. Policy and operation: `docs/product/design-partners.md`; migration `20290312000101_design_partners.sql`.
## Lifecycle
Create (staff) → roll out by percentage or per-tenant override → remove the flag and its dead branch within a release or two. Record owner and removal date in the flag description.
