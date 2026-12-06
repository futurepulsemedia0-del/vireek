-- Staff expansion candidates (20290315000000): staff gate, argument validation, scope rules, threshold (pgTAP).
-- Run with:  supabase test db        Needs 20290303000000 (plan entitlements) + 20281104000000 (staff helpers) + 20290315000000.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000e0001', 'e1@exp.test'), ('00000000-0000-0000-0000-0000000e0002', 'e2@exp.test'),
  ('00000000-0000-0000-0000-0000000e0003', 'e3@exp.test'), ('00000000-0000-0000-0000-0000000e0004', 'e4@exp.test'),
  ('00000000-0000-0000-0000-0000000e0005', 'e5@exp.test'), ('00000000-0000-0000-0000-0000000e0009', 'staff@exp.test');
insert into public.profiles (id, email, role) values
  ('00000000-0000-0000-0000-0000000e0001', 'e1@exp.test', 'owner'), ('00000000-0000-0000-0000-0000000e0002', 'e2@exp.test', 'owner'),
  ('00000000-0000-0000-0000-0000000e0003', 'e3@exp.test', 'owner'), ('00000000-0000-0000-0000-0000000e0004', 'e4@exp.test', 'owner'),
  ('00000000-0000-0000-0000-0000000e0005', 'e5@exp.test', 'owner'), ('00000000-0000-0000-0000-0000000e0009', 'staff@exp.test', 'owner');
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000e0009';
-- e1 professional 85/100 (candidate) | e2 professional 10/100 | e3 professional 100/100 but in dunning | e4 enterprise 99/100 (candidate) | e5 free 100/100
update public.profiles set status = 'active', plan_tier_override = 'professional', minutes_included = 100, minutes_used_this_month = 85 where id = '00000000-0000-0000-0000-0000000e0001';
update public.profiles set status = 'active', plan_tier_override = 'professional', minutes_included = 100, minutes_used_this_month = 10 where id = '00000000-0000-0000-0000-0000000e0002';
update public.profiles set status = 'active', plan_tier_override = 'professional', minutes_included = 100, minutes_used_this_month = 100, dunning_stage = 1 where id = '00000000-0000-0000-0000-0000000e0003';
update public.profiles set status = 'active', plan_tier_override = 'enterprise', minutes_included = 100, minutes_used_this_month = 99 where id = '00000000-0000-0000-0000-0000000e0004';
update public.profiles set status = 'active', plan_tier_override = 'free', minutes_included = 100, minutes_used_this_month = 100 where id = '00000000-0000-0000-0000-0000000e0005';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e0001","role":"authenticated"}', true);
select throws_ok($$select public.staff_expansion_candidates(80, 50)$$, '42501', 'forbidden', 'a tenant owner (non-staff) is refused');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000e0009","role":"authenticated"}', true);
select throws_ok($$select public.staff_expansion_candidates(10, 50)$$, '22023', 'invalid_threshold', 'threshold below 50 is rejected');
select throws_ok($$select public.staff_expansion_candidates(80, 0)$$, '22023', 'invalid_limit', 'limit 0 is rejected');

create temp table r on commit drop as select public.staff_expansion_candidates(80, 200) as j;
grant select on r to authenticated;
select ok((select j->'candidates' from r) @> '[{"account_id":"00000000-0000-0000-0000-0000000e0001"}]'::jsonb, 'professional account at 85% is a candidate');
select ok(not ((select j->'candidates' from r) @> '[{"account_id":"00000000-0000-0000-0000-0000000e0002"}]'::jsonb), '10% is not');
select ok(not ((select j->'candidates' from r) @> '[{"account_id":"00000000-0000-0000-0000-0000000e0003"}]'::jsonb), 'open dunning excludes the account');
select ok((select j->'candidates' from r) @> '[{"account_id":"00000000-0000-0000-0000-0000000e0004"}]'::jsonb, 'enterprise is judged on minutes (null seat limit is ignored)');
select ok(not ((select j->'candidates' from r) @> '[{"account_id":"00000000-0000-0000-0000-0000000e0005"}]'::jsonb), 'free tier is excluded');
select ok((select (j->>'matched')::int from r) >= 2, 'matched count covers the candidates');

select * from finish();
rollback;
