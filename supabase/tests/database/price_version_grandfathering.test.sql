-- Price version + grandfathering: client write guard, stamping on new subscriptions, state maths, staff-only RPCs,
-- extend-only locks, notice checks, config change control and audit trail (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner1@acme.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'owner2@acme.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'owner3@acme.test'),
  ('00000000-0000-0000-0000-0000000000a4', 'owner4@acme.test'),
  ('00000000-0000-0000-0000-0000000000a5', 'owner5@acme.test');
insert into public.profiles (id, plan, created_at, is_staff) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true),
  ('00000000-0000-0000-0000-0000000000a1', 'pro', now() - interval '60 days', false),
  ('00000000-0000-0000-0000-0000000000a2', 'pro', now() - interval '60 days', false),
  ('00000000-0000-0000-0000-0000000000a3', 'pro', now() - interval '60 days', false);

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- Known policy values for this test run (as the test superuser).
update public.pricing_grandfathering_config set current_price_version = 'v1', notice_days = 30 where id;

-- ---------- structure ----------
select ok((select relrowsecurity from pg_class where oid = 'public.pricing_grandfathering_config'::regclass), 'RLS is enabled on the config table');
select policies_are('public', 'pricing_grandfathering_config', array[]::name[], 'the config table has no client policy at all');
select ok(not has_table_privilege('authenticated', 'public.pricing_grandfathering_config', 'SELECT'), 'authenticated cannot read the config table');
select ok(not has_table_privilege('anon', 'public.pricing_grandfathering_config', 'SELECT'), 'anon cannot read the config table');
select has_column('public', 'profiles', 'price_version', 'profiles.price_version exists');
select has_column('public', 'profiles', 'price_locked_until', 'profiles.price_locked_until exists');
select has_column('public', 'profiles', 'price_version_set_at', 'profiles.price_version_set_at exists');
select is((select count(*)::int from public.pricing_grandfathering_config), 1, 'exactly one config row');
select throws_ok($$delete from public.pricing_grandfathering_config$$, '42501', 'pricing_grandfathering_config_no_delete', 'the config row cannot be deleted');
select ok(not has_function_privilege('anon', 'public.staff_grandfathering_list(text, integer, integer)', 'EXECUTE'), 'anon cannot execute the staff list');

-- ---------- state maths ----------
select is(public.price_version_state(null, null, 'v2', date '2030-01-10'), 'no_subscription', 'no label is no_subscription');
select is(public.price_version_state('v2', null, 'v2', date '2030-01-10'), 'current', 'current label is current');
select is(public.price_version_state('v1', null, 'v2', date '2030-01-10'), 'grandfathered', 'older label without an end date is grandfathered');
select is(public.price_version_state('v1', date '2030-01-10', 'v2', date '2030-01-10'), 'locked', 'the last protected day is still locked');
select is(public.price_version_state('v1', date '2030-06-01', 'v2', date '2030-01-10'), 'locked', 'a future end date is locked');
select is(public.price_version_state('v1', date '2030-01-09', 'v2', date '2030-01-10'), 'migratable', 'the day after the lock the account is migratable');
select is(public.price_version_notice_deadline(null, 30), null::date, 'no end date means no notice deadline');
select is(public.price_version_notice_deadline(date '2030-12-31', 30), date '2030-12-02', 'deadline = locked_until + 1 - notice_days');

-- ---------- stamping ----------
insert into public.profiles (id, plan, created_at, stripe_subscription_id) values
  ('00000000-0000-0000-0000-0000000000a4', 'pro', now(), 'sub_test_a4');
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a4'), 'v1', 'a profile created with a subscription id is stamped with the current version');
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), null, 'a profile without a subscription has no label');

update public.profiles set stripe_subscription_id = 'sub_test_a3' where id = '00000000-0000-0000-0000-0000000000a3';
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'v1', 'the first subscription id stamps the current version');

update public.pricing_grandfathering_config set current_price_version = 'v2' where id;
update public.profiles set stripe_subscription_id = 'sub_test_a3' where id = '00000000-0000-0000-0000-0000000000a3';
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'v1', 'the same subscription id (webhook replay) never changes the label');

update public.profiles set price_locked_until = current_date + 90 where id = '00000000-0000-0000-0000-0000000000a3';
update public.profiles set stripe_subscription_id = 'sub_test_a3_new' where id = '00000000-0000-0000-0000-0000000000a3';
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), 'v2', 'a different subscription id is a new sale at the current version');
select is((select price_locked_until from public.profiles where id = '00000000-0000-0000-0000-0000000000a3'), null::date, 'a new sale clears the old lock');
update public.pricing_grandfathering_config set current_price_version = 'v1' where id;

-- ---------- client guard ----------
update public.profiles set stripe_subscription_id = 'sub_test_a1', price_version = 'v0' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set stripe_subscription_id = 'sub_test_a2', price_version = 'v0' where id = '00000000-0000-0000-0000-0000000000a2';
select is((select price_version from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'), 'v0', 'an explicit label set in the same statement is kept');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.profiles set price_version = 'v1' where id = '00000000-0000-0000-0000-0000000000a1'$$, '42501', null, 'a tenant cannot change its own price_version');
select throws_ok($$update public.profiles set price_locked_until = date '2099-01-01' where id = '00000000-0000-0000-0000-0000000000a1'$$, '42501', null, 'a tenant cannot set its own lock date');
select lives_ok($$update public.profiles set plan = plan where id = '00000000-0000-0000-0000-0000000000a1'$$, 'an unrelated own-row update still works');
select throws_ok($$select public.staff_grandfathering_list()$$, '42501', 'forbidden', 'a non-staff user cannot list');
select throws_ok($$select public.staff_grandfathering_set_lock('v0', current_date + 90)$$, '42501', 'forbidden', 'a non-staff user cannot set a lock');
select throws_ok($$select public.staff_grandfathering_set_config('PC-2099-0001', 'v3', null)$$, '42501', 'forbidden', 'a non-staff user cannot change the config');
reset role;

-- ---------- staff RPCs ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.staff_grandfathering_set_lock('v1', current_date + 90)$$, '22023', 'version_is_current', 'the current version cannot be locked');
select throws_ok($$select public.staff_grandfathering_set_lock('v0', current_date + 10)$$, '22023', 'lock_date_inside_notice_period', 'an end date inside the notice period is refused');
select throws_ok($$select public.staff_grandfathering_set_lock('V 0', current_date + 90)$$, '22023', 'invalid_version', 'a malformed version is refused');
select is((public.staff_grandfathering_set_lock('v0', current_date + 90) ->> 'updated')::int, 2, 'the cohort lock updates both v0 accounts');
select is((public.staff_grandfathering_set_lock('v0', current_date + 60) ->> 'updated')::int, 0, 'an earlier date never shortens an existing lock');
select is((public.staff_grandfathering_set_lock('v0', current_date + 120, '00000000-0000-0000-0000-0000000000a1') ->> 'updated')::int, 1, 'a lock can be extended for one account');
select is(
  (select (a ->> 'state') from jsonb_array_elements(public.staff_grandfathering_list('locked') -> 'accounts') a
    where a ->> 'account_id' = '00000000-0000-0000-0000-0000000000a1'),
  'locked', 'the list shows the account as locked');
select is(
  (select count(*)::int from jsonb_array_elements(public.staff_grandfathering_list() -> 'accounts') a where a ? 'email'),
  0, 'the list carries no e-mail field');
select throws_ok($$select public.staff_grandfathering_list('nonsense')$$, '22023', 'invalid_state', 'an unknown state filter is refused');
reset role;

-- An expired lock becomes migratable; migrating records the change and checks the notice date.
update public.profiles set price_locked_until = current_date - 1 where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is((select (a ->> 'state') from jsonb_array_elements(public.staff_grandfathering_list('migratable') -> 'accounts') a
            where a ->> 'account_id' = '00000000-0000-0000-0000-0000000000a2'), 'migratable', 'an expired lock is migratable');
select throws_ok($$select public.staff_grandfathering_mark_migrated('00000000-0000-0000-0000-0000000000a1', current_date - 60)$$, '22023', 'account_not_migratable', 'a locked account cannot be marked migrated');
select throws_ok($$select public.staff_grandfathering_mark_migrated('00000000-0000-0000-0000-0000000000a2', current_date)$$, '22023', 'notice_too_late', 'a notice sent too late is refused');
select is(public.staff_grandfathering_mark_migrated('00000000-0000-0000-0000-0000000000a2', current_date - 60) ->> 'price_version', 'v1', 'a timely notice lets the migration be recorded');
reset role;
select is((select price_locked_until from public.profiles where id = '00000000-0000-0000-0000-0000000000a2'), null::date, 'the lock is cleared after migration');

-- ---------- config change control ----------
insert into public.pricing_changes (change_ref, title, summary, grandfathering, effective_date, status, requested_by, approved_by, approved_at)
values ('PC-2099-0001', 'Test change', 'Approved test record for the grandfathering config.', 'grandfathered', current_date + 60, 'approved',
        '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', now());
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.staff_grandfathering_set_config('PC-2099-0002', 'v3', null)$$, '42501', 'change_not_approved', 'an unknown change record is refused');
select throws_ok($$select public.staff_grandfathering_set_config('PC-2099-0001', null, 14)$$, '22023', 'notice_days_can_only_increase', 'notice_days cannot be lowered through the RPC');
select is(public.staff_grandfathering_set_config('PC-2099-0001', 'v3', 45) ->> 'notice_days', '45', 'an approved record allows a new version and a longer notice');
reset role;

-- ---------- audit ----------
select ok((select count(*) from public.staff_audit_log where metadata ->> 'view' like 'grandfathering_%') >= 4, 'staff actions are audited');

select * from finish();
rollback;
