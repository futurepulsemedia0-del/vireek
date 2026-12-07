-- Sales pipeline source/owner + staff-only forecast read (pgTAP).
-- Needs 20290306000100_sales_pipeline.sql and 20290402000100_sales_pipeline_source_owner.sql.  Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000e1', 'member@vireek.test')
on conflict (id) do nothing;
insert into public.profiles (id, plan, created_at, is_staff) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true),
  ('00000000-0000-0000-0000-0000000000a1', 'pro', now() - interval '60 days', false)
on conflict (id) do update set is_staff = excluded.is_staff;

-- A member of the STAFF-owned (Vireek) account.
insert into public.team_members (account_owner_id, member_email, member_name, user_id)
values ('00000000-0000-0000-0000-0000000000c1', 'member@vireek.test', 'Mia Member', '00000000-0000-0000-0000-0000000000e1');

-- Stages and deals of the Vireek account, plus one customer deal that must never show up (inserted as superuser).
insert into public.crm_pipeline_stages (user_id, stage_key, label, position, win_probability_pct, forecast_category) values
  ('00000000-0000-0000-0000-0000000000c1', 'qualified', 'Qualified', 10, 10, 'pipeline'),
  ('00000000-0000-0000-0000-0000000000c1', 'proposal', 'Proposal', 30, 50, 'best_case');
insert into public.crm_deals (user_id, title, amount, currency, status, stage, close_date, source) values
  ('00000000-0000-0000-0000-0000000000c1', 'Alpha', 1000, 'USD', 'open', 'Qualified', '2026-06-30', 'inbound'),
  ('00000000-0000-0000-0000-0000000000c1', 'Bravo', 2000, 'USD', 'open', 'Proposal', '2026-07-15', 'referral'),
  ('00000000-0000-0000-0000-0000000000a1', 'Customer deal', 500, 'USD', 'open', 'Qualified', '2026-06-30', 'other');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ---------- structure and constraints (as the test superuser) ----------
select has_column('public', 'crm_deals', 'source', 'crm_deals has a source column');
select has_column('public', 'crm_deals', 'owner_user_id', 'crm_deals has an owner_user_id column');
select ok(not has_function_privilege('anon', 'public.staff_sales_pipeline(uuid)', 'EXECUTE'), 'anon cannot execute staff_sales_pipeline');
select throws_ok($$ insert into public.crm_deals (user_id, title, source) values ('00000000-0000-0000-0000-0000000000c1', 'Bad source', 'spam') $$,
  '23514', null, 'a source outside the vocabulary is rejected');
select throws_ok($$ insert into public.crm_deals (user_id, title, owner_user_id) values ('00000000-0000-0000-0000-0000000000c1', 'Foreign owner', '00000000-0000-0000-0000-0000000000a1') $$,
  '22023', null, 'an owner from another account is rejected');
select lives_ok($$ insert into public.crm_deals (user_id, title, amount, currency, status, stage, source, owner_user_id)
  values ('00000000-0000-0000-0000-0000000000c1', 'Member owned', 300, 'USD', 'open', 'Qualified', 'partner', '00000000-0000-0000-0000-0000000000e1') $$,
  'a member of the account can own a deal');

-- ---------- staff user: owner defaults and changes ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');

select lives_ok($$ insert into public.crm_deals (title, amount, currency, status, stage) values ('Default owner', 100, 'USD', 'open', 'Qualified') $$,
  'a signed-in user can add a deal without choosing an owner');
select is((select owner_user_id from public.crm_deals where title = 'Default owner'), '00000000-0000-0000-0000-0000000000c1'::uuid,
  'the owner defaults to the creating user');
select throws_ok($$ update public.crm_deals set owner_user_id = '00000000-0000-0000-0000-0000000000a1' where title = 'Default owner' $$,
  '22023', null, 'the owner cannot be changed to someone outside the account');
select lives_ok($$ update public.crm_deals set owner_user_id = '00000000-0000-0000-0000-0000000000e1' where title = 'Default owner' $$,
  'the owner can be changed to a member of the account');

-- ---------- staff user: the forecast read ----------
select is(jsonb_array_length(public.staff_sales_pipeline() -> 'stages'), 2, 'staff get the stages of the Vireek account');
select is(jsonb_array_length(public.staff_sales_pipeline() -> 'deals'), 4, 'staff get the deals of the Vireek account');
select is(jsonb_array_length(public.staff_sales_pipeline() -> 'accounts'), 1, 'only staff-owned accounts are offered');
select is((public.staff_sales_pipeline() ->> 'account')::uuid, '00000000-0000-0000-0000-0000000000c1'::uuid, 'the staff account is selected by default');
select is((select d ->> 'source' from jsonb_array_elements(public.staff_sales_pipeline() -> 'deals') d where d ->> 'title' = 'Alpha'), 'inbound', 'the source is returned');
select is((select d ->> 'owner_name' from jsonb_array_elements(public.staff_sales_pipeline() -> 'deals') d where d ->> 'title' = 'Member owned'), 'Mia Member',
  'the owner name falls back to the team member name');
select is((select count(*)::int from jsonb_array_elements(public.staff_sales_pipeline() -> 'deals') d where d ->> 'title' = 'Customer deal'), 0,
  'a customer deal is never returned');
select throws_ok($$ select public.staff_sales_pipeline('00000000-0000-0000-0000-0000000000a1') $$, '42501', null,
  'a customer account cannot be selected');
select lives_ok($$ select public.staff_sales_pipeline('00000000-0000-0000-0000-0000000000c1') $$, 'a staff-owned account can be selected explicitly');

-- ---------- customer owner and anonymous ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.staff_sales_pipeline() $$, '42501', null, 'a non-staff account cannot call the staff read');
select is((select count(*)::int from public.crm_deals where title = 'Alpha'), 0, 'a customer account cannot see the Vireek deals through RLS');

select pg_temp.act_as_anon();
select throws_ok($$ select public.staff_sales_pipeline() $$, '42501', null, 'anon cannot call the staff read');

select * from finish();
rollback;
