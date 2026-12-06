-- Success plans: staff-only access, closed catalogue, immutability, one active goal per metric,
-- live measurement parity with value_effective_events, account isolation, audit (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- ---- fixtures ---------------------------------------------------------------
-- a1, a2 = customer owners, b1 = Vireek staff, c1 = non-staff user (a team member's login).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@test.dev'),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@test.dev'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@test.dev'),
  ('00000000-0000-0000-0000-0000000000c1', 'member@test.dev')
on conflict (id) do nothing;
insert into public.profiles (id, email, role, is_staff) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@test.dev', 'owner', false),
  ('00000000-0000-0000-0000-0000000000a2', 'a2@test.dev', 'owner', false),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@test.dev', 'owner', true),
  ('00000000-0000-0000-0000-0000000000c1', 'member@test.dev', 'owner', false)
on conflict (id) do update set role = excluded.role, is_staff = excluded.is_staff;

-- Value ledger (inserted as the table owner; the ledger is append-only, not insert-protected).
insert into public.value_events (id, user_id, source_feature, type, amount, unit, currency, confidence, method_note, evidence_ref, supersedes_ref, occurred_at) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'calls', 'recovered_revenue', 4000, 'cents', 'USD', 'estimated', 't', 'call:1', null, now() - interval '5 days'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'jobs',  'recovered_revenue', 9000, 'cents', 'USD', 'measured',  't', 'job:1',  'call:1', now() - interval '3 days'),
  ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'jobs',  'recovered_revenue', 2500, 'cents', 'USD', 'measured',  't', 'job:2',  null, now() - interval '2 days'),
  ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a1', 'jobs',  'recovered_revenue', 700,  'cents', 'USD', 'measured',  't', 'job:3',  null, now() - interval '40 days'),
  ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000a1', 'jobs',  'recovered_revenue', 111,  'cents', 'EUR', 'measured',  't', 'job:4',  null, now() - interval '1 day'),
  ('20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000a1', 'calls', 'saved_hours',       30,  'minutes', null, 'estimated', 't', 'call:2', null, now() - interval '1 day'),
  ('20000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000a2', 'jobs',  'recovered_revenue', 5000, 'cents', 'USD', 'measured',  't', 'job:9',  null, now() - interval '1 day');
-- The owner of a1 decided event 3 was not due to Vireek.
insert into public.value_event_reviews (user_id, value_event_id, decision, decided_by)
values ('00000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-000000000003', 'not_due_to_vireek', '00000000-0000-0000-0000-0000000000a1');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- ---- 1. structure and RLS ---------------------------------------------------
select is((select relrowsecurity from pg_class where oid = 'public.success_plans'::regclass), true, 'RLS is enabled on success_plans');
select is((select count(*)::int from pg_policies where tablename = 'success_plans'), 0, 'no client policies exist: the table is RPC-only');

-- ---- 2. measurement parity with the ledger's own effective-events rules ------
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_measured', 'USD'), 9000::bigint,
  'measured USD = job:1 only (job:2 reviewed out, job:3 outside the window, EUR excluded)');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_estimated', 'USD'), 0::bigint,
  'an estimate superseded by a measured event is not counted');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_measured', 'EUR'), 111::bigint, 'currencies are never mixed');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'saved_minutes_estimated', null), 30::bigint, 'saved minutes are summed in minutes');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'saved_minutes_measured', null), 0::bigint, 'measured and estimated are separate metrics');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_measured', 'USD'),
  (select coalesce(sum(amount), 0)::bigint from public.value_effective_events(now() - interval '30 days', now())
    where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'recovered_revenue' and confidence = 'measured' and currency = 'USD'),
  'parity: same answer as value_effective_events()');
select is(public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a2', 'recovered_revenue_measured', 'USD'), 5000::bigint, 'another account is measured on its own data');
select throws_ok($$select public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'made_up_metric', 'USD')$$, '22023', 'unknown_metric', 'a metric outside the catalogue is rejected');
select throws_ok($$select public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'saved_minutes_estimated', 'USD')$$, '22023', 'currency_mismatch', 'minutes with a currency is rejected');
select throws_ok($$select public._success_plan_metric_value('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_measured', null)$$, '22023', 'currency_mismatch', 'money without a currency is rejected');

-- ---- 3. non-staff cannot do anything ----------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select * from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1')$$, '42501', 'forbidden', 'non-staff cannot list');
select throws_ok($$select public.staff_success_plan_measure('00000000-0000-0000-0000-0000000000a1', 'saved_minutes_estimated', null)$$, '42501', 'forbidden', 'non-staff cannot measure');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Recover more', 'recovered_revenue_measured', 'USD', 0, 100, current_date + 30)$$, '42501', 'forbidden', 'non-staff cannot create');
select throws_ok($$select * from public.success_plans$$, '42501', null, 'non-staff cannot read the table directly');
reset role;

-- ---- 4. staff create / validation -------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select * from public.success_plans$$, '42501', null, 'even staff cannot read the table directly (audited RPCs only)');
select isnt(public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', '  Recover more after-hours revenue  ', 'recovered_revenue_measured', 'usd', 9000, 20000, current_date + 30, 'Read from the Results ledger'), null,
  'staff can create a goal (currency is normalised)');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Duplicate', 'recovered_revenue_measured', 'USD', 0, 100, current_date + 30)$$, '23505', null, 'a second ACTIVE goal on the same metric and currency is rejected');
select lives_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Same metric, other currency', 'recovered_revenue_measured', 'EUR', 0, 100, current_date + 30)$$, 'the same metric in another currency is allowed');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Flat goal', 'saved_minutes_estimated', null, 100, 100, current_date + 30)$$, '23514', null, 'target must exceed baseline');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Past review', 'saved_minutes_estimated', null, 0, 100, current_date - 1)$$, '22023', 'invalid_review_date', 'review date in the past is rejected');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Far review', 'saved_minutes_estimated', null, 0, 100, current_date + 5000)$$, '22023', 'invalid_review_date', 'review date beyond the cap is rejected');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'x', 'saved_minutes_estimated', null, 0, 100, current_date + 30)$$, '23514', null, 'goal text must be 3 to 300 characters');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000b1', 'Staff is not a customer', 'saved_minutes_estimated', null, 0, 100, current_date + 30)$$, '22023', 'invalid_account', 'a staff profile is not a valid account');
select throws_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-00000000dead', 'No such account', 'saved_minutes_estimated', null, 0, 100, current_date + 30)$$, '22023', 'invalid_account', 'an unknown account is rejected');

-- ---- 5. list: scoping and live value ----------------------------------------
select is((select current_value from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 9000::bigint, 'list shows the live current value for an active goal');
select is((select count(*)::int from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a2')), 0, 'goals of one account never appear under another');
select is(public.staff_success_plan_measure('00000000-0000-0000-0000-0000000000a1', 'recovered_revenue_measured', 'USD'), 9000::bigint, 'staff measure matches');

-- ---- 6. update and close -----------------------------------------------------
select lives_ok($$select public.staff_success_plan_update((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'Recover more revenue', 25000, current_date + 45)$$, 'staff can change goal text, target and review date');
select throws_ok($$select public.staff_success_plan_update((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'Too low', 9000, current_date + 45)$$, '23514', null, 'an update cannot push the target to the baseline');
select throws_ok($$select public.staff_success_plan_close((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'in_progress', null)$$, '22023', 'invalid_status', 'close accepts only achieved / missed / dropped');
select lives_ok($$select public.staff_success_plan_close((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'achieved', 'Hit target in the first review')$$, 'staff can close a goal');
select is((select status || ':' || (current_value is null)::text from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'achieved:true', 'a closed goal reports no live value');
select throws_ok($$select public.staff_success_plan_close((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'missed', null)$$, '42501', 'goal_closed', 'a closed goal cannot be closed again');
select throws_ok($$select public.staff_success_plan_update((select id from public.staff_success_plan_list('00000000-0000-0000-0000-0000000000a1') where currency = 'USD'), 'Edit after close', 30000, current_date + 45)$$, '42501', 'goal_closed', 'a closed goal cannot be edited');
select lives_ok($$select public.staff_success_plan_create('00000000-0000-0000-0000-0000000000a1', 'Next quarter goal', 'recovered_revenue_measured', 'USD', 9000, 30000, current_date + 60)$$, 'after closing, a new active goal on the same metric is allowed');
reset role;

-- ---- 7. integrity (table owner included) ------------------------------------
select throws_ok($$update public.success_plans set baseline_value = 1 where currency = 'EUR'$$, '42501', null, 'baseline cannot be rewritten');
select throws_ok($$update public.success_plans set metric_key = 'saved_minutes_estimated', currency = null where currency = 'EUR'$$, '42501', null, 'metric cannot be rewritten');
select throws_ok($$update public.success_plans set goal = 'rewrite history' where status = 'achieved'$$, '42501', null, 'a closed goal is frozen');
select throws_ok($$delete from public.success_plans$$, '42501', null, 'goals cannot be deleted');
select throws_ok($$truncate public.success_plans$$, '42501', null, 'goals cannot be truncated');

-- ---- 8. audit ---------------------------------------------------------------
select cmp_ok((select count(*)::int from public.staff_audit_log
  where staff_id = '00000000-0000-0000-0000-0000000000b1' and metadata ->> 'view' = 'success_plan' and metadata ->> 'op' = 'write'), '>=', 1, 'staff writes are audited');

select * from finish();
rollback;
