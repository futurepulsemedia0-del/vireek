-- Synthetic probe health (pgTAP): dead-man switch classification, privileges, heartbeat registry rows.
-- Migration under test: 20290411000000_synthetic_probe_heartbeats.sql          Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'probe-tenant@acme.test') on conflict do nothing;
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000a1') on conflict (id) do nothing;
update public.profiles set is_synthetic_tenant = true where id = '00000000-0000-0000-0000-0000000000a1';

insert into public.synthetic_probe_targets (id, region, label, target_number, tenant_user_id, probe_caller_number, probe_phone_number_id, probe_assistant_id, interval_minutes, created_at) values
  ('10000000-0000-0000-0000-000000000001', 'r-new',   'new',   '+15550000001', '00000000-0000-0000-0000-0000000000a1', '+15559000001', 'p', 'a', 15, now() - interval '10 minutes'),
  ('10000000-0000-0000-0000-000000000002', 'r-stale', 'stale', '+15550000002', '00000000-0000-0000-0000-0000000000a1', '+15559000002', 'p', 'a', 15, now() - interval '2 hours'),
  ('10000000-0000-0000-0000-000000000003', 'r-err',   'err',   '+15550000003', '00000000-0000-0000-0000-0000000000a1', '+15559000003', 'p', 'a', 15, now() - interval '2 hours'),
  ('10000000-0000-0000-0000-000000000004', 'r-ok',    'ok',    '+15550000004', '00000000-0000-0000-0000-0000000000a1', '+15559000004', 'p', 'a', 15, now() - interval '2 hours'),
  ('10000000-0000-0000-0000-000000000005', 'r-fail',  'fail',  '+15550000005', '00000000-0000-0000-0000-0000000000a1', '+15559000005', 'p', 'a', 15, now() - interval '2 hours'),
  ('10000000-0000-0000-0000-000000000006', 'r-off',   'off',   '+15550000006', '00000000-0000-0000-0000-0000000000a1', '+15559000006', 'p', 'a', 15, now() - interval '2 hours'),
  ('10000000-0000-0000-0000-000000000007', 'r-fast',  'fast',  '+15550000007', '00000000-0000-0000-0000-0000000000a1', '+15559000007', 'p', 'a', 5,  now() - interval '25 minutes'),
  ('10000000-0000-0000-0000-000000000008', 'r-old',   'old',   '+15550000008', '00000000-0000-0000-0000-0000000000a1', '+15559000008', 'p', 'a', 15, now() - interval '5 hours');
update public.synthetic_probe_targets set active = false where id = '10000000-0000-0000-0000-000000000006';

insert into public.synthetic_probe_runs (target_id, region, scenario_key, status, started_at, finished_at) values
  ('10000000-0000-0000-0000-000000000003', 'r-err',  'book_hvac_repair', 'error',  now() - interval '30 minutes', now() - interval '29 minutes'),
  ('10000000-0000-0000-0000-000000000004', 'r-ok',   'book_hvac_repair', 'passed', now() - interval '12 minutes', now() - interval '10 minutes'),
  ('10000000-0000-0000-0000-000000000005', 'r-fail', 'book_hvac_repair', 'failed', now() - interval '7 minutes',  now() - interval '5 minutes'),
  ('10000000-0000-0000-0000-000000000008', 'r-old',  'book_hvac_repair', 'passed', now() - interval '4 hours',    now() - interval '4 hours'),
  ('10000000-0000-0000-0000-000000000008', 'r-old',  'book_hvac_repair', 'error',  now() - interval '1 hour',     now() - interval '59 minutes');

-- ---------------------------------------------------------- classification --
set local role service_role;
select is((select status from public.synthetic_probe_health() where region = 'r-new'),   'ok',           'new target inside its first window is ok');
select is((select status from public.synthetic_probe_health() where region = 'r-stale'), 'stale',        'no run ever started after the window is stale');
select is((select status from public.synthetic_probe_health() where region = 'r-err'),   'probe_errors', 'only error runs since creation is probe_errors');
select is((select status from public.synthetic_probe_health() where region = 'r-ok'),    'ok',           'recent passed run is ok');
select is((select status from public.synthetic_probe_health() where region = 'r-fail'),  'ok',           'a product failure is not a probe failure');
select is((select count(*)::int from public.synthetic_probe_health() where region = 'r-off'), 0,         'inactive targets are excluded');
select is((select status from public.synthetic_probe_health() where region = 'r-fast'),  'stale',        'interval 5 uses the 20 minute floor');
select is((select status from public.synthetic_probe_health() where region = 'r-old'),   'probe_errors', 'old verdict followed by error runs is probe_errors');
reset role;

-- -------------------------------------------------------------- privileges --
set local role authenticated;
select throws_ok($$select * from public.synthetic_probe_health()$$, '42501', null, 'authenticated cannot execute');
reset role;
set local role anon;
select throws_ok($$select * from public.synthetic_probe_health()$$, '42501', null, 'anon cannot execute');
reset role;

-- --------------------------------------------------------------- registry --
select is((select count(*)::int from public.job_heartbeats
            where job_name in ('synthetic-probe-dispatch', 'synthetic-probe-verify', 'slo-evaluate', 'synthetic-probe-health') and kind = 'sql'),
          4, 'four monitor-only heartbeat rows are registered');

select * from finish();
rollback;
