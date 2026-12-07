-- Pricing governance (task 32): structured old/new items, approval needs items, entitlement change log (pgTAP).
-- Run with:  supabase test db        (NOT run in the environment that produced this file: no Postgres was available.)
-- Extends pricing_changes.test.sql. Fixtures mirror it: a1 and b1 are staff approvers, c1 is staff only, d1 is a customer.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@gov.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@gov.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'c1@gov.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@gov.test')
on conflict (id) do nothing;
insert into profiles (id, email, role, is_staff) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@gov.test', 'owner', true),
  ('00000000-0000-0000-0000-0000000000b1', 'b1@gov.test', 'owner', true),
  ('00000000-0000-0000-0000-0000000000c1', 'c1@gov.test', 'owner', true),
  ('00000000-0000-0000-0000-0000000000d1', 'd1@gov.test', 'owner', false)
on conflict (id) do update set is_staff = excluded.is_staff, role = excluded.role;
insert into pricing_change_approvers (user_id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1')
on conflict do nothing;

-- ---- 1. privileges / RLS -----------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.pricing_change_items'::regclass), 'RLS on pricing_change_items');
select ok((select relrowsecurity from pg_class where oid = 'public.entitlement_change_log'::regclass), 'RLS on entitlement_change_log');
select ok(not has_table_privilege('authenticated', 'public.pricing_change_items', 'select'), 'clients cannot read items directly');
select ok(not has_table_privilege('authenticated', 'public.entitlement_change_log', 'select'), 'clients cannot read the entitlement log directly');
select ok(not has_table_privilege('authenticated', 'public.entitlement_change_log', 'insert'), 'clients cannot write the entitlement log');
select hasnt_column('public', 'pricing_change_items', 'user_id', 'no user_id column (erase_user_rows must not target audit evidence)');
select hasnt_column('public', 'entitlement_change_log', 'user_id', 'no user_id column on the entitlement log');

-- ---- 2. propose with items -----------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
set local role authenticated;
select throws_ok(
  $$select public.staff_pricing_change_propose_with_items('Customer try', 'A customer must not be able to propose.', current_date + 60, 'grandfathered', array['starter'], 30,
     '[{"subject_kind":"plan_price","plan_id":"starter","field_key":"monthly","old":9900,"new":10900,"unit":"minor_units","currency":"usd","reason":"Test reason long enough"}]'::jsonb)$$,
  '42501', 'forbidden', 'non-staff cannot propose');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select throws_ok(
  $$select public.staff_pricing_change_propose_with_items('No items', 'A proposal without items is refused.', current_date + 60, 'grandfathered', array['starter'], 30, '[]'::jsonb)$$,
  '22023', 'items_required', 'at least one item is required');
select throws_ok(
  $$select public.staff_pricing_change_propose_with_items('Same value', 'Old equals new must be refused by the database.', current_date + 60, 'grandfathered', array['starter'], 30,
     '[{"subject_kind":"plan_limit","plan_id":"starter","field_key":"seats","old":2,"new":2,"unit":"count","reason":"Nothing changes here"}]'::jsonb)$$,
  '23514', null, 'old = new is rejected');
select throws_ok(
  $$select public.staff_pricing_change_propose_with_items('Float price', 'Money must be integer minor units.', current_date + 60, 'grandfathered', array['starter'], 30,
     '[{"subject_kind":"plan_price","plan_id":"starter","field_key":"monthly","old":99.5,"new":109,"unit":"minor_units","currency":"usd","reason":"Float should fail here"}]'::jsonb)$$,
  '23514', null, 'price with decimals is rejected');
select throws_ok(
  $$select public.staff_pricing_change_propose_with_items('Missing new', 'An item needs both old and new keys.', current_date + 60, 'grandfathered', array['starter'], 30,
     '[{"subject_kind":"plan_limit","plan_id":"starter","field_key":"seats","old":2,"unit":"count","reason":"Missing the new key"}]'::jsonb)$$,
  '22023', 'invalid_item', 'missing new key is rejected');
select is((select count(*)::int from pricing_changes where title in ('No items', 'Same value', 'Float price', 'Missing new')), 0, 'a bad item rolls the whole proposal back');
select lives_ok(
  $$select public.staff_pricing_change_propose_with_items('Raise starter', 'Starter monthly price and seat limit change.', current_date + 60, 'grandfathered', array['starter'], 30,
     '[{"subject_kind":"plan_price","plan_id":"starter","field_key":"monthly","old":9900,"new":10900,"unit":"minor_units","currency":"usd","reason":"Cost increase, owner decision","stripe_price_id":"price_ABC12345"},
       {"subject_kind":"plan_limit","plan_id":"starter","field_key":"seats","old":2,"new":3,"unit":"count","reason":"Offset part of the increase"}]'::jsonb)$$,
  'staff can propose with items');
reset role;
select set_config('t.a', (select id::text from pricing_changes where title = 'Raise starter'), true);
select is((select count(*)::int from pricing_change_items where change_id = current_setting('t.a')::uuid), 2, 'both items stored');
select is((select created_by::text from pricing_change_items where change_id = current_setting('t.a')::uuid and field_key = 'seats'), '00000000-0000-0000-0000-0000000000a1', 'item records who wrote it');

-- ---- 3. add item rules --------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
select throws_ok(
  $$select public.staff_pricing_change_add_item(current_setting('t.a')::uuid, 'plan_limit', 'starter', 'locations', '1'::jsonb, '2'::jsonb, 'Someone else adds an item')$$,
  '42501', 'forbidden', 'only the requester can add items');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select lives_ok(
  $$select public.staff_pricing_change_add_item(current_setting('t.a')::uuid, 'plan_limit', 'starter', 'locations', '1'::jsonb, '2'::jsonb, 'Requester adds a third item', 'count')$$,
  'requester can add an item while proposed');
select throws_ok(
  $$select public.staff_pricing_change_add_item(current_setting('t.a')::uuid, 'plan_limit', 'starter', 'locations', '1'::jsonb, '3'::jsonb, 'Same field twice is refused', 'count')$$,
  '23505', null, 'the same field cannot be listed twice');
reset role;

-- ---- 4. append-only ----------------------------------------------------------------
select throws_ok($$update pricing_change_items set reason = 'rewritten history here' where change_id = current_setting('t.a')::uuid$$, '42501', 'pricing_change_items_append_only', 'items cannot be edited');
select throws_ok($$delete from pricing_change_items where change_id = current_setting('t.a')::uuid$$, '42501', 'pricing_change_items_append_only', 'items cannot be deleted');
select throws_ok($$truncate public.pricing_change_items$$, '42501', 'pricing_change_items_append_only', 'items cannot be truncated');

-- ---- 5. approval needs items; two-person rule still holds ---------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select lives_ok($$select public.staff_pricing_change_propose('Bare change', 'Proposed the old way, with no structured items.', current_date + 60, 'grandfathered', array['business'], null)$$, 'the original propose function still works');
reset role;
select set_config('t.b', (select id::text from pricing_changes where title = 'Bare change'), true);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
select throws_ok($$select public.staff_pricing_change_decide(current_setting('t.b')::uuid, 'approve')$$, '22023', 'items_required', 'a change without items cannot be approved');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select throws_ok($$select public.staff_pricing_change_decide(current_setting('t.a')::uuid, 'approve')$$, '42501', 'two_person_rule', 'requester still cannot approve');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
select lives_ok($$select public.staff_pricing_change_set_counsel(current_setting('t.a')::uuid, 'completed')$$, 'counsel recorded (notice change)');
select lives_ok($$select public.staff_pricing_change_decide(current_setting('t.a')::uuid, 'approve', 'ok')$$, 'second approver approves a change that has items');
reset role;
select throws_ok(
  $$insert into pricing_change_items (change_id, subject_kind, plan_id, field_key, old_value, new_value, reason, created_by)
    values (current_setting('t.a')::uuid, 'plan_limit', 'starter', 'smsPerMonth', '300'::jsonb, '400'::jsonb, 'Late item after approval', '00000000-0000-0000-0000-0000000000a1')$$,
  '42501', 'pricing_change_items_frozen', 'no item can be added after approval');

-- ---- 6. detail RPC ------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
set local role authenticated;
select is((public.staff_pricing_change_detail(current_setting('t.a')::uuid) -> 'change' ->> 'status'), 'approved', 'detail shows the approved status');
select is(jsonb_array_length(public.staff_pricing_change_detail(current_setting('t.a')::uuid) -> 'items'), 3, 'detail returns all items');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
set local role authenticated;
select throws_ok($$select public.staff_pricing_change_detail(current_setting('t.a')::uuid)$$, '42501', 'forbidden', 'customers cannot read the detail');
reset role;

-- ---- 7. entitlement change log ----------------------------------------------------
-- Changes made as the database owner (SQL editor style) with a reason and a PC reference.
select set_config('request.jwt.claim.sub', '', true);   -- no signed-in user: auth.uid() is NULL
select set_config('app.change_reason', 'Pilot contract, owner approved', true);
select set_config('app.pricing_change_ref', 'PC-2026-0001', true);
update profiles set plan_tier_override = 'professional', extra_users = 2 where id = '00000000-0000-0000-0000-0000000000d1';
select set_config('app.change_reason', '', true);
select set_config('app.pricing_change_ref', '', true);
select is((select count(*)::int from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1'), 2, 'one row per changed field');
select is((select new_value #>> '{}' from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1' and field_key = 'plan_tier_override'), 'professional', 'new value recorded');
select is((select reason from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1' and field_key = 'extra_users'), 'Pilot contract, owner approved', 'reason recorded from app.change_reason');
select is((select actor_kind from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1' and field_key = 'extra_users'), 'database', 'a change without a session is attributed to the database role');
select is((select pricing_change_ref from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1' and field_key = 'extra_users'), 'PC-2026-0001', 'PC reference recorded');

-- an update that changes nothing relevant writes nothing
update profiles set plan_tier_override = 'professional', extra_users = 2 where id = '00000000-0000-0000-0000-0000000000d1';
select is((select count(*)::int from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1'), 2, 'unchanged values are not logged again');

select throws_ok($$update entitlement_change_log set reason = 'edited' where account_id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', 'entitlement_change_log_append_only', 'the log cannot be edited');
select throws_ok($$delete from entitlement_change_log where account_id = '00000000-0000-0000-0000-0000000000d1'$$, '42501', 'entitlement_change_log_append_only', 'the log cannot be deleted');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', true);
set local role authenticated;
select is(jsonb_array_length(public.staff_entitlement_change_log('00000000-0000-0000-0000-0000000000d1')), 2, 'staff can read one account''s change history');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000d1', true);
set local role authenticated;
select throws_ok($$select public.staff_entitlement_change_log('00000000-0000-0000-0000-0000000000d1')$$, '42501', 'forbidden', 'a customer cannot read the log, not even their own');
reset role;

select * from finish();
rollback;
