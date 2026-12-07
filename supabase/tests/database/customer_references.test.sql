-- Customer references: staff-only RLS, evidence constraints, write-time guards and delete protection (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@acme.test');
insert into public.profiles (id, plan, created_at, is_staff, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true, 'owner'),
  ('00000000-0000-0000-0000-0000000000a1', 'starter', now() - interval '60 days', false, 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'starter', now() - interval '60 days', false, 'member');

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

-- ---------- structure (as the test superuser) ----------
select ok((select relrowsecurity from pg_class where oid = 'public.customer_references'::regclass), 'RLS is enabled');
select policies_are('public', 'customer_references',
  array['customer_references_staff_select', 'customer_references_staff_insert', 'customer_references_staff_update', 'customer_references_staff_delete'],
  'exactly the four staff policies exist');
select ok(not has_table_privilege('anon', 'public.customer_references', 'SELECT'), 'anon has no SELECT');
select ok(not has_table_privilege('anon', 'public.customer_references', 'INSERT'), 'anon has no INSERT');

-- ---------- staff: inserts and normalisation ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');

select lives_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, contact_email, scopes)
  values ('00000000-0000-0000-0000-0000000000a1', '  Acme Plumbing ', ' Alex ', 'owner', ' ALEX@ACME.TEST ', array['quote', 'logo', 'quote']) $$,
  'staff can record a request');
select is((select public_name from public.customer_references where contact_name = 'Alex'), 'Acme Plumbing', 'public_name is trimmed');
select is((select contact_email from public.customer_references where contact_name = 'Alex'), 'alex@acme.test', 'email is trimmed and lower-cased');
select is((select scopes from public.customer_references where contact_name = 'Alex'), array['logo', 'quote'], 'scopes are de-duplicated and sorted');
select is((select status from public.customer_references where contact_name = 'Alex'), 'requested', 'status defaults to requested');
select is((select created_by from public.customer_references where contact_name = 'Alex'), '00000000-0000-0000-0000-0000000000c1'::uuid, 'created_by defaults to the caller');

select lives_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on, case_study_slug)
  values ('00000000-0000-0000-0000-0000000000a1', 'Acme Plumbing', 'Alex', 'owner', 'granted', array['case_study'], '2026-10-01', 'approvals/acme.pdf', 'Alex Smith, Owner', '2027-10-01', 'acme-plumbing') $$,
  'staff can record a complete grant');

-- ---------- integrity constraints ----------
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'granted', array['logo']) $$, '23514', null, 'a grant without evidence is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'granted', array['logo'], '2026-10-01', 'e', 'a', null) $$, '23514', null, 'a grant needs an expiry');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'granted', array['logo'], '2026-10-01', 'e', 'a', '2026-10-01') $$, '23514', null, 'expiry must be after consent');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'granted', array[]::text[], '2026-10-01', 'e', 'a', '2027-10-01') $$, '23514', null, 'a grant needs a scope');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, scopes)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', array['billboard']) $$, '23514', null, 'a scope outside the vocabulary is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'ceo') $$, '23514', null, 'a role outside the vocabulary is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, contact_email)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'not an email') $$, '23514', null, 'a malformed email is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, scopes, case_study_slug)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', array['logo'], 'acme-plumbing') $$, '23514', null, 'a story link needs the case_study scope');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, scopes, case_study_slug)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', array['case_study'], 'Bad Slug') $$, '23514', null, 'a malformed slug is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'revoked') $$, '23514', null, 'a revoked row needs a revocation date');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, revoked_on)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', '2026-10-01') $$, '23514', null, 'only a revoked row may carry a revocation date');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role)
  values ('00000000-0000-0000-0000-0000000000a2', 'X', 'X', 'owner') $$, '22023', null, 'the account must be an owner profile');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role)
  values ('00000000-0000-0000-0000-0000000000ff', 'X', 'X', 'owner') $$, '22023', null, 'an unknown account is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, status, scopes, consent_on, consent_evidence_ref, approved_by, expires_on)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', 'granted', array['logo'], current_date + 30, 'e', 'a', current_date + 400) $$, '22023', null, 'a future consent date is rejected');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role, created_by)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner', '00000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'a row cannot be attributed to another user');
select is((select count(*)::int from public.customer_references), 2, 'no rejected insert left a row behind');

-- ---------- locks on granted and revoked rows ----------
select throws_ok($$ update public.customer_references set scopes = array['case_study', 'video'] where status = 'granted' $$, '22023', null, 'a granted row''s scope cannot be widened');
select throws_ok($$ update public.customer_references set expires_on = '2030-01-01' where status = 'granted' $$, '22023', null, 'a granted row''s expiry cannot be extended in place');
select throws_ok($$ update public.customer_references set status = 'declined' where status = 'granted' $$, '22023', null, 'a grant cannot be turned back into a refusal');
select throws_ok($$ update public.customer_references set account_owner_id = '00000000-0000-0000-0000-0000000000c1' where status = 'granted' $$, '22023', null, 'the account cannot be changed');
select lives_ok($$ update public.customer_references set contact_name = 'Alexandra', notes = 'call Tuesday' where status = 'granted' $$, 'contact and notes of a grant can change');
select lives_ok($$ update public.customer_references set status = 'revoked', revoked_on = current_date where status = 'granted' $$, 'a grant can be revoked');
select is((select consent_evidence_ref from public.customer_references where status = 'revoked'), 'approvals/acme.pdf', 'revocation keeps the grant evidence');
select throws_ok($$ update public.customer_references set status = 'granted', revoked_on = null where status = 'revoked' $$, '22023', null, 'revocation is final');

-- ---------- delete protection ----------
select is((with d as (delete from public.customer_references where status = 'revoked' returning 1) select count(*)::int from d), 0, 'a revoked row cannot be deleted');
select is((with d as (delete from public.customer_references where status = 'requested' returning 1) select count(*)::int from d), 1, 'a request can be deleted');

-- ---------- non-staff and anon ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.customer_references), 0, 'the customer''s own owner sees nothing');
select throws_ok($$ insert into public.customer_references (account_owner_id, public_name, contact_name, contact_role)
  values ('00000000-0000-0000-0000-0000000000a1', 'X', 'X', 'owner') $$, '42501', null, 'a non-staff user cannot insert');
select is((with u as (update public.customer_references set notes = 'tamper' returning 1) select count(*)::int from u), 0, 'a non-staff user cannot update');

select pg_temp.act_as_anon();
select throws_ok($$ select count(*) from public.customer_references $$, '42501', null, 'anon is denied');

select * from finish();
rollback;
