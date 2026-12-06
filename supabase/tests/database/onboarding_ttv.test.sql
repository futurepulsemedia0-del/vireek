-- Onboarding time-to-value (20290305000000): milestone trigger, stall alert lifecycle, idempotent evaluator, access control (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000f0001', 't1@ttv.test'), ('00000000-0000-0000-0000-0000000f0009', 'staff@ttv.test');
insert into public.profiles (id, email, role) values
  ('00000000-0000-0000-0000-0000000f0001', 't1@ttv.test', 'owner'), ('00000000-0000-0000-0000-0000000f0009', 'staff@ttv.test', 'owner');
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000f0009';
-- A watched account that signed up 5 days ago and never finished setup (seeded stall limit for setup_completed is 24 h).
update public.profiles set status = 'active', created_at = now() - interval '5 days', onboarding_completed = false where id = '00000000-0000-0000-0000-0000000f0001';

select is((select next_position from public.account_ttv_v where account_id = '00000000-0000-0000-0000-0000000f0001'), 1::smallint, 'next milestone is setup_completed');
select ok(exists (select 1 from public.account_ttv_stalled_v where account_id = '00000000-0000-0000-0000-0000000f0001' and milestone = 'setup_completed'), 'account is reported as stalled');

select public.ttv_evaluate_stalls();
select public.ttv_evaluate_stalls();
select is((select count(*)::int from public.ttv_stall_alerts where account_id = '00000000-0000-0000-0000-0000000f0001' and resolved_at is null), 1, 'evaluator is idempotent: one active alert after two runs');

update public.profiles set onboarding_completed = true where id = '00000000-0000-0000-0000-0000000f0001';
select is((select count(*)::int from public.account_milestone_events where account_id = '00000000-0000-0000-0000-0000000f0001' and milestone = 'setup_completed'), 1, 'trigger stamped setup_completed once');
select public.ttv_evaluate_stalls();
select is((select resolution from public.ttv_stall_alerts where account_id = '00000000-0000-0000-0000-0000000f0001' order by fired_at desc limit 1), 'milestone_reached', 'alert auto-resolves when the milestone is reached');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000f0001","role":"authenticated"}', true);
select throws_ok($$select * from public.account_ttv_v$$, '42501', null, 'tenants cannot read the per-account view');
select throws_ok($$select public.staff_ttv_overview(30)$$, '42501', 'forbidden', 'non-staff cannot read the overview');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000f0009","role":"authenticated"}', true);
select throws_ok($$select public.staff_ttv_overview(0)$$, '22023', 'invalid_days', 'window outside 1..365 is rejected');
select ok((select (public.staff_ttv_overview(30)->>'signups')::int) >= 0, 'staff can read the overview');

select * from finish();
rollback;
