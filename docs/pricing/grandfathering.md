# Price-change and grandfathering policy

Status: DRAFT policy plus tooling. Nothing here has been run against production, Stripe or a live Supabase project.
Legal items are marked **[COUNSEL]**, owner decisions **TODO(owner)**, facts to confirm **[VERIFY]**.
This extends `docs/pricing/change-control.md` (who approves a pricing change and which grandfathering rule it uses). It does not replace it.

## 1. Principle

An existing customer stays on the price terms they signed up under until a date Vireek has configured and has given notice for.
New customers get the current terms. **No code in this repository changes a Stripe price, subscription, coupon or invoice.** Moving a customer to new terms is a manual action in Stripe by a named person.

## 2. Terms used

| Term | Meaning |
| --- | --- |
| `price_version` | Short label of the price terms a subscription was sold under (`profiles.price_version`, for example `v1`). Labels: TODO(owner) |
| `current_price_version` | Label stamped on every NEW Stripe subscription (`pricing_grandfathering_config`) |
| `price_locked_until` | Last day the account is protected on its label. Empty = no end date configured, so nothing moves the account |
| `notice_days` | Notice Vireek commits to before an account leaves an older version. Default 30 (mirrors `price_change_notices`). TODO(counsel) |
| New terms start | The day after `price_locked_until` |

## 3. Account states

| State | Condition | What it means |
| --- | --- | --- |
| `no_subscription` | no label | Nothing to protect |
| `current` | label = current | On today's terms |
| `grandfathered` | older label, no end date | Protected with no end date. Stays until the owner decides |
| `locked` | older label, today <= `price_locked_until` | Protected until that date |
| `migratable` | older label, lock ended | Eligible for new terms. **Nothing happens by itself** |

## 4. Rules (enforced by the database, not by the UI)

1. Customers cannot read or write these fields through the API.
2. A new Stripe subscription id stamps the current label. The same id (renewal, plan change, webhook replay) never changes it. A different id (re-subscription after cancellation) is a new sale: restamped, lock cleared.
3. Locks can only be extended through the staff functions. Shortening a lock already promised is a decision for the owner and counsel, done deliberately in the SQL editor. **[COUNSEL]**
4. An end date must leave room for the notice period (new terms start >= today + `notice_days`).
5. Recording a migration needs the date the notice was sent, and it must be at least `notice_days` before the new terms start.
6. Changing `current_price_version` or raising `notice_days` needs an approved or effective `pricing_changes` record (two-person rule, counsel review for notice). `notice_days` cannot be lowered through the function.
7. Every staff action is written to `staff_audit_log` (ids and counts only).

## 5. Procedure for a price change

1. Decide the rule in `change-control.md` (section 3). For existing customers use `grandfathered` unless counsel has approved otherwise.
2. Propose and approve the change (`staff_pricing_change_propose`, then `staff_pricing_change_decide` by a different approver).
3. Create the new Stripe prices in Stripe. Keep the OLD prices active so existing subscriptions keep paying them (`docs/pricing-overhaul-release-checklist.md`).
4. Set the new label: `select public.staff_grandfathering_set_config('PC-YYYY-NNNN', 'v2', null);`
   New subscriptions are stamped `v2` from this moment. Existing ones stay `v1`.
5. (Optional) Give the old cohort an end date: `select public.staff_grandfathering_set_lock('v1', date 'YYYY-MM-DD');`
6. Send the notice with the existing notice tooling (`price_change_notices` / `send-billing-notices`). Notice text and channel: TODO(counsel). Last day to send: `locked_until + 1 - notice_days` (shown as `notice_deadline` by `staff_grandfathering_list`).
7. After the lock ends, list eligible accounts: `select public.staff_grandfathering_list('migratable');`
8. For each account: change the subscription in Stripe by hand, then record it: `select public.staff_grandfathering_mark_migrated('<account id>', date '<notice sent on>');`
   Check afterwards that `plan` and `minutes_included` still match the new Stripe price (the webhook owns those fields).

## 6. Notice period (setting)

`pricing_grandfathering_config.notice_days`, default 30, allowed 30 to 365. Stored per policy, not per customer. Contract terms, local law and the wording of the published terms may require more or different. TODO(counsel)

## 7. Decisions and inputs the owner must supply

| Item | Owner | Status |
| --- | --- | --- |
| Label names (`v1`, `v2`, ...) and which historical price sets they stand for | TODO(owner) | open |
| Whether early customers get an end date at all, or stay open-ended | TODO(owner) | open |
| Notice period, notice wording and channel; whether a longer period applies per region or contract | TODO(counsel) | open |
| Whether customers may be shown their own lock date in the app and whether that creates a promise | TODO(counsel) | open |
| Whether a returning (cancelled, re-subscribed) customer may keep their old terms | TODO(owner) | proposed: no |
| Who may approve (`pricing_change_approvers` is empty by design) | TODO(owner) | open |

## 8. Known limits

- `price_version` is a record and a guard rail. Stripe prices on the subscription are what actually bill. If a person changes the Stripe price without recording it, the label is wrong.
- The backfill labels every account that already has a Stripe subscription with the current label. Finer history needs manual labels before the first price change.
- A subscription replaced by a new id for technical reasons (not a new sale) is restamped. Fix by hand in the SQL editor if it happens.
- There is no staff screen yet. The functions are called from SQL or a staff tool.

## 9. How to check

- Database tests: `supabase test db` (file `supabase/tests/database/price_version_grandfathering.test.sql`).
- Quick look: `select public.staff_grandfathering_list();` as a staff user returns the config and accounts.

Rollback is in the header of `supabase/migrations/20290314000001_price_version_grandfathering.sql`. Do not run it without the owner and counsel: lock dates may be promises made to customers. **[COUNSEL]**
