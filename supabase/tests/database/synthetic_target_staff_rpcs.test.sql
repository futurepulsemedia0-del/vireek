-- Staff RPCs for synthetic probe targets (pgTAP). Migration: 20290411000100_synthetic_target_staff_rpcs.sql
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'probe-tenant@acme.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'plain-user@acme.test') on conflict do nothing;
insert into public.profiles (id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000c1')
  on conflict (id) do nothing;
update public.profiles set is_synthetic_tenant = true where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000b1';

insert into public.synthetic_probe_targets (id, region, label, target_number, tenant_user_id, probe_caller_number, probe_phone_number_id, probe_assistant_id, interval_minutes, next_run_at) values
  ('10000000-0000-0000-0000-000000000001', 'r-one', 'one', '+15550000001', '00000000-0000-0000-0000-0000000000a1', '+15559000001', 'p', 'a', 15, now() + interval '1 hour');

-- non-staff user
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000c1"}', true);
set local role authenticated;
select throws_ok($$select public.staff_synthetic_target_set_active('10000000-0000-0000-0000-000000000001', false)$$, '42501', 'forbidden', 'plain user cannot pause a target');
select throws_ok($$select public.staff_synthetic_target_set_interval('10000000-0000-0000-0000-000000000001', 30)$$, '42501', 'forbidden', 'plain user cannot change the interval');
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select public.staff_synthetic_target_set_active('10000000-0000-0000-0000-000000000001', false)$$, '42501', null, 'anon has no execute privilege');
reset role;

-- staff
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-0000-0000-0000000000b1"}', true);
set local role authenticated;
select is((select (public.staff_synthetic_target_set_active('10000000-0000-0000-0000-000000000001', false)->>'changed')::boolean), true, 'staff pauses a target');
select is((select (public.staff_synthetic_target_set_active('10000000-0000-0000-0000-000000000001', false)->>'changed')::boolean), false, 'repeating the same state changes nothing');
select is((select (public.staff_synthetic_target_set_active('10000000-0000-0000-0000-000000000001', true)->>'changed')::boolean), true, 'staff resumes a target');
select is((select (public.staff_synthetic_target_set_interval('10000000-0000-0000-0000-000000000001', 30)->>'interval_minutes')::int), 30, 'staff changes the interval');
select throws_ok($$select public.staff_synthetic_target_set_interval('10000000-0000-0000-0000-000000000001', 4)$$, '22023', 'invalid_arguments', 'interval below 5 rejected');
select throws_ok($$select public.staff_synthetic_target_set_interval('10000000-0000-0000-0000-000000000001', 1441)$$, '22023', 'invalid_arguments', 'interval above 1440 rejected');
select throws_ok($$select public.staff_synthetic_target_set_active('10000000-0000-0000-0000-0000000000ff', true)$$, 'P0002', 'target_not_found', 'unknown target rejected');
reset role;

select is((select active from public.synthetic_probe_targets where id = '10000000-0000-0000-0000-000000000001'), true, 'final state active');
select ok((select next_run_at <= now() + interval '31 minutes' from public.synthetic_probe_targets where id = '10000000-0000-0000-0000-000000000001'), 'next_run_at pulled in by resume / shorter interval');
select is((select count(*)::int from public.audit_log where target_id = '10000000-0000-0000-0000-000000000001' and user_id = '00000000-0000-0000-0000-0000000000a1'), 3,
          'three audited changes (pause, resume, interval); the no-op and failures wrote nothing');
select is((select actor_id::text from public.audit_log where action = 'synthetic_target.deactivated' limit 1), '00000000-0000-0000-0000-0000000000b1', 'audit row records the staff actor');

select * from finish();
rollback;
