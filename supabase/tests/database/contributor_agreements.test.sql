-- Contributor agreements checklist: staff-only RLS, no delete, link and status rules, immutable history, audit trail (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test');
insert into public.profiles (id, plan, created_at, is_staff) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true),
  ('00000000-0000-0000-0000-0000000000a1', 'pro', now() - interval '60 days', false);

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

-- ---------- structure ----------
select ok((select relrowsecurity from pg_class where oid = 'public.contributor_agreements'::regclass), 'RLS is enabled');
select policies_are('public', 'contributor_agreements',
  array['contributor_agreements_staff_select', 'contributor_agreements_staff_insert', 'contributor_agreements_staff_update'],
  'exactly three staff policies and no delete policy');
select ok(not has_table_privilege('authenticated', 'public.contributor_agreements', 'DELETE'), 'authenticated has no DELETE');
select ok(not has_table_privilege('authenticated', 'public.contributor_agreements', 'TRUNCATE'), 'authenticated has no TRUNCATE');
select ok(not has_table_privilege('anon', 'public.contributor_agreements', 'SELECT'), 'anon has no SELECT on the table');
select ok(not has_table_privilege('anon', 'public.contributor_agreement_status_v', 'SELECT'), 'anon has no SELECT on the view');
select ok((select coalesce(reloptions @> array['security_invoker=true'], false) from pg_class where oid = 'public.contributor_agreement_status_v'::regclass),
  'the view runs with the caller''s rights (security_invoker)');

-- ---------- link validation ----------
select ok(public.contributor_agreement_link_valid('https://files.example.test/agreements/abc123'), 'an https link is valid');
select ok(not public.contributor_agreement_link_valid('http://files.example.test/a'), 'plain http is rejected');
select ok(not public.contributor_agreement_link_valid('https://user:pw@files.example.test/a'), 'credentials in a URL are rejected');
select ok(not public.contributor_agreement_link_valid('https://files.example.test/a b'), 'whitespace is rejected');
select ok(not public.contributor_agreement_link_valid('docs/legal/signed.pdf'), 'a repository path is rejected');
select ok(not public.contributor_agreement_link_valid(null), 'null is rejected by the helper');

-- ---------- anon and non-staff ----------
select pg_temp.act_as_anon();
select throws_ok($$select 1 from public.contributor_agreements$$, '42501', null, 'anon cannot read');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.contributor_agreements), 0, 'a tenant owner sees no rows');
select throws_ok(
  $$insert into public.contributor_agreements (person_name, role_title, engagement_type) values ('Test Person', 'Engineer', 'contractor')$$,
  '42501', null, 'a tenant owner cannot insert');
reset role;

-- ---------- staff writes ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select lives_ok(
  $$insert into public.contributor_agreements (person_name, role_title, engagement_type) values ('  Test Person  ', ' Engineer ', 'contractor')$$,
  'staff can add a pending row');
select is((select person_name from public.contributor_agreements limit 1), 'Test Person', 'text is trimmed');
select is((select status from public.contributor_agreements limit 1), 'pending', 'a new row is pending');
select throws_ok(
  $$update public.contributor_agreements set status = 'signed' where person_name = 'Test Person'$$,
  '23514', null, 'signed needs a date and a link');
select throws_ok(
  $$update public.contributor_agreements set signed_on = current_date where person_name = 'Test Person'$$,
  '23514', null, 'pending cannot carry a signing date');
select throws_ok(
  $$update public.contributor_agreements set status = 'signed', signed_on = current_date + 30, doc_link = 'https://files.example.test/a' where person_name = 'Test Person'$$,
  '22023', 'signed_on_in_future', 'a future signing date is refused');
select throws_ok(
  $$update public.contributor_agreements set status = 'signed', signed_on = current_date, doc_link = 'http://files.example.test/a' where person_name = 'Test Person'$$,
  '23514', null, 'an insecure link is refused');
select lives_ok(
  $$update public.contributor_agreements set status = 'signed', signed_on = current_date, doc_link = 'https://files.example.test/a', template_version = 'v1' where person_name = 'Test Person'$$,
  'a complete signed row is accepted');
select is((select has_document_link from public.contributor_agreement_status_v where person_name = 'Test Person'), true, 'the view shows that a link exists');
select throws_ok(
  $$delete from public.contributor_agreements where person_name = 'Test Person'$$,
  '42501', null, 'staff cannot delete');
select lives_ok(
  $$update public.contributor_agreements set status = 'superseded' where person_name = 'Test Person'$$,
  'a row can be superseded');
select throws_ok(
  $$update public.contributor_agreements set status = 'signed' where person_name = 'Test Person'$$,
  '22023', 'superseded_is_final', 'a superseded row cannot be reopened');
reset role;

-- ---------- audit ----------
select is((select count(*)::int from public.staff_audit_log where metadata ->> 'view' = 'contributor_agreement_change'), 3,
  'insert, sign and supersede were audited');
select is((select count(*)::int from public.staff_audit_log where metadata ->> 'view' = 'contributor_agreement_change'
            and (metadata ? 'person_name' or metadata ? 'doc_link')), 0, 'audit rows carry no name and no link');

select * from finish();
rollback;
