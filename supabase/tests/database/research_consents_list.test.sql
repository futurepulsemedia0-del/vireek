-- staff_list_research_consents(): staff see consents with account details; nobody else can call it (pgTAP).
-- Needs 20290312000102 and 20290312000103 applied.  Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'staff@rc.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'owner-a@rc.test');
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000f1';

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create or replace function pg_temp.act_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
insert into public.research_recruit_consents (tenant_id, status, scope, evidence)
  values ('00000000-0000-0000-0000-0000000000f2', 'granted', '{interview}', 'ticket reference');

select is((select count(*)::int from public.staff_list_research_consents()), 1, 'staff see the consent record');
select is((select email from public.staff_list_research_consents() limit 1), 'owner-a@rc.test', 'with the account email, which RLS hides from staff on profiles');
select ok((select scope = '{interview}'::text[] and status = 'granted' from public.staff_list_research_consents() limit 1), 'scope and status are returned');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select throws_ok($$select * from public.staff_list_research_consents()$$, '42501', null, 'a customer cannot call it');
select pg_temp.act_anon();
select throws_ok($$select * from public.staff_list_research_consents()$$, '42501', null, 'anon cannot call it');
select pg_temp.act_admin();
select ok(has_function_privilege('authenticated', 'public.staff_list_research_consents()', 'EXECUTE') and not has_function_privilege('anon', 'public.staff_list_research_consents()', 'EXECUTE'),
  'execute is granted to authenticated only');

select * from finish();
rollback;
