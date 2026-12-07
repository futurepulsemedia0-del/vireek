## 7. Governance records: structured old/new lines and per-account limit history

Added by `supabase/migrations/20290401000001_pricing_governance.sql`; UI at `/staff/pricing-governance`. Nothing here touches Stripe.

**Structured lines (`pricing_change_items`).** Every `change` proposal lists what moves: plan, field, old value, new value, reason (and optionally the Stripe price id a human will edit by hand). Prices are integer minor units; unlimited is JSON `null`. Lines are append-only and can only be added while the proposal is `proposed`.
Use `staff_pricing_change_propose_with_items(...)` (one transaction: a bad line rolls the proposal back). `staff_pricing_change_decide` now refuses to approve a `change` that has no lines (`items_required`). Baselines need none. A proposal created with the older `staff_pricing_change_propose` and no lines must be withdrawn and proposed again.

**Per-account limit history (`entitlement_change_log`).** A trigger on `profiles` records every change to `plan`, `plan_tier_override`, `custom_limits`, `extra_users`, `extra_locations`, `extra_numbers`, `extra_concurrent` and `minutes_included`: old, new, who (`staff`, `service`, `database`), optional reason and PC reference. When you change these in the SQL editor, give the context first:

```sql
SET LOCAL app.change_reason = 'Pilot contract, owner approved';
SET LOCAL app.pricing_change_ref = 'PC-2026-0007';   -- optional
```

Not logged: the initial plan at signup, `stripe_subscription_id`, and the code constants (those are covered by the CI ledger in section 6).

**Retention [COUNSEL].** Both tables are audit evidence, append-only, keyed by `account_id` with no foreign key and no `user_id` column, so they survive account erasure. Whether that is acceptable, and for how long, is a counsel decision. **TODO(owner)**: record the retention period here once decided.

**Open decisions for the owner.** (1) Add at least two staff accounts to `pricing_change_approvers` (the table is empty by default). (2) Whether changes to `custom_limits` / `plan_tier_override` should also REQUIRE an approved `pricing_changes` row (today they are logged, not blocked, to keep offline-billed enterprise contracts workable).
