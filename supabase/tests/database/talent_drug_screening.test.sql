-- Talent Network optional drug-screening step (pgTAP): owner-only access, consent-first, post-offer only,
-- append-only log, no data beyond status + consent, hire gate untouched.
-- Migration under test: 20290312000100_talent_drug_screening.sql
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- O owner, M admin team member (can_manage_team / can_view_billing: still NOT allowed), X owner of another account.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000d5a01', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000d5a02', 'admin@acme.test'),
  ('00000000-0000-0000-0000-0000000d5b01', 'owner@other.test');
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000d5a02';
insert into public.team_members (id, account_owner_id, member_email, member_name, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-0000000d5c02', '00000000-0000-0000-0000-0000000d5a01', 'admin@acme.test', 'Ada Admin', 'admin',
   '00000000-0000-0000-0000-0000000d5a02', 'active', '{"can_manage_team": true, "can_view_billing": true}');

insert into public.talent_postings (id, account_owner_id, slug, title, trade, summary, description, company_name) values
  ('00000000-0000-0000-0000-0000000d5d01', '00000000-0000-0000-0000-0000000d5a01', 'service-tech-acme', 'Service technician',
   (public.talent_trades())[1], 'Install and repair work for residential customers.',
   'Install and repair work for residential customers across the metro area, with a company vehicle.', 'Acme Services');
insert into public.talent_applications (id, posting_id, account_owner_id, status) values
  ('00000000-0000-0000-0000-0000000d5e01', '00000000-0000-0000-0000-0000000d5d01', '00000000-0000-0000-0000-0000000d5a01', 'interview'),
  ('00000000-0000-0000-0000-0000000d5e02', '00000000-0000-0000-0000-0000000d5d01', '00000000-0000-0000-0000-0000000d5a01', 'offer'),
  ('00000000-0000-0000-0000-0000000d5e03', '00000000-0000-0000-0000-0000000d5d01', '00000000-0000-0000-0000-0000000d5a01', 'hired');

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
create or replace function pg_temp.act_as_super() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); end $$;

-- --------------------------------------------------------------- structure --
select ok((select relrowsecurity from pg_class where oid = 'public.talent_drug_screenings'::regclass), 'screenings: RLS on');
select ok((select relrowsecurity from pg_class where oid = 'public.talent_drug_screening_events'::regclass), 'log: RLS on');
select ok(not has_table_privilege('authenticated', 'public.talent_drug_screenings', 'insert'), 'no client INSERT on screenings');
select ok(not has_table_privilege('authenticated', 'public.talent_drug_screenings', 'update'), 'no client UPDATE on screenings');
select ok(not has_table_privilege('authenticated', 'public.talent_drug_screening_events', 'insert'), 'no client INSERT on the log');
select ok(not has_table_privilege('anon', 'public.talent_drug_screenings', 'select'), 'anon cannot read screenings');
select ok(not has_function_privilege('anon', 'public.talent_set_drug_screening(uuid, text, date, text)', 'execute'), 'anon cannot set a status');
select ok(not exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name in ('talent_drug_screenings', 'talent_drug_screening_events')
     and column_name ~* '(result|substance|panel|lab|vendor|provider|specimen|report|note|document|score)'
), 'no column can hold a result, substance, vendor, specimen, report or note');
select ok(pg_get_functiondef('public.talent_compute_compliance(uuid)'::regprocedure) !~* 'drug_screening',
  'the hire gate does not read screening status');
select ok(pg_get_functiondef('public.talent_get_applicant(uuid)'::regprocedure) !~* 'drug_screening',
  'applicant views for managers do not expose screening status');

-- ------------------------------------------------------------- owner flows --
select pg_temp.act_as('00000000-0000-0000-0000-0000000d5a01');
select is(public.talent_get_drug_screening('00000000-0000-0000-0000-0000000d5e02') ->> 'status', 'not_required', 'a missing row reads as not_required');
select is((select count(*)::int from public.talent_drug_screenings), 0, 'reading does not create a row');
select is(public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'not_required') ->> 'status', 'not_required', 'not_required with nothing on file is a no-op');
select is((select count(*)::int from public.talent_drug_screenings), 0, 'the no-op created no empty row');

select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'pending') $$,
  '22023', 'drug_screening_consent_required', 'a screening cannot be recorded without consent');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e01', 'pending', current_date) $$,
  '22023', 'drug_screening_after_offer_only', 'a screening cannot be recorded before a conditional offer');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'positive', current_date) $$,
  '22023', 'drug_screening_invalid_status', 'an unknown status is rejected');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'pending', current_date + 5) $$,
  '22023', 'drug_screening_invalid_consent_date', 'a future consent date is rejected');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'pending', current_date - 400) $$,
  '22023', 'drug_screening_invalid_consent_date', 'a consent date over a year old is rejected');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'pending', current_date, repeat('x', 41)) $$,
  '22023', 'drug_screening_invalid_form_ref', 'an overlong form reference is rejected');

select is(public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'pending', current_date - 2, 'consent-v1') ->> 'status', 'pending', 'owner records pending with consent');
select is((select consent_on from public.talent_drug_screenings where application_id = '00000000-0000-0000-0000-0000000d5e02'), current_date - 2, 'consent date stored');
select is((select consent_recorded_by from public.talent_drug_screenings where application_id = '00000000-0000-0000-0000-0000000d5e02'),
  '00000000-0000-0000-0000-0000000d5a01'::uuid, 'consent is attributed to the recorder');
select is(public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'passed') ->> 'status', 'passed', 'status moves without retyping consent');
select is((select consent_form_ref from public.talent_drug_screenings where application_id = '00000000-0000-0000-0000-0000000d5e02'), 'consent-v1', 'the form reference is kept');
select is(public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'passed') ->> 'status', 'passed', 'repeating the same status is accepted');
select is((select count(*)::int from public.talent_drug_screening_events where application_id = '00000000-0000-0000-0000-0000000d5e02'), 2,
  'the log holds one entry per real change (not_required>pending, pending>passed)');
select is((select array_agg(from_status || '>' || to_status order by to_status desc) from public.talent_drug_screening_events where application_id = '00000000-0000-0000-0000-0000000d5e02'),
  array['not_required>pending', 'pending>passed'], 'the log records statuses only');
select is(public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e03', 'failed', current_date) ->> 'status', 'failed', 'a hired application can have a status recorded');

-- Hire gate untouched.
select is(public.talent_compute_compliance('00000000-0000-0000-0000-0000000d5e03')::text !~* 'drug', true, 'compliance output never mentions screening');

-- ------------------------------------------------------------ append-only --
select throws_ok($$ update public.talent_drug_screening_events set to_status = 'passed' $$, '42501', null, 'owner cannot edit the log');
select pg_temp.act_as_super();
select throws_ok($$ update public.talent_drug_screening_events set to_status = 'passed' $$, '42501', 'drug_screening_log_immutable', 'even a privileged UPDATE cannot edit the log');
select pg_temp.act_as('00000000-0000-0000-0000-0000000d5a01');

-- --------------------------------------------------------- access control --
select pg_temp.act_as('00000000-0000-0000-0000-0000000d5a02');
select is((select count(*)::int from public.talent_drug_screenings), 0, 'an admin with can_manage_team sees no screening rows');
select is((select count(*)::int from public.talent_drug_screening_events), 0, 'an admin sees no log rows');
select throws_ok($$ select public.talent_get_drug_screening('00000000-0000-0000-0000-0000000d5e02') $$, '42501', 'drug_screening_forbidden', 'an admin cannot read a status');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'failed', current_date) $$, '42501', 'drug_screening_forbidden', 'an admin cannot record a status');

select pg_temp.act_as('00000000-0000-0000-0000-0000000d5b01');
select is((select count(*)::int from public.talent_drug_screenings), 0, 'another account owner sees nothing');
select throws_ok($$ select public.talent_get_drug_screening('00000000-0000-0000-0000-0000000d5e02') $$, '42501', 'drug_screening_forbidden', 'another owner cannot read this application');
select throws_ok($$ select public.talent_set_drug_screening('00000000-0000-0000-0000-0000000d5e02', 'failed', current_date) $$, '42501', 'drug_screening_forbidden', 'another owner cannot record against it');

select pg_temp.act_as_anon();
select throws_ok($$ select public.talent_get_drug_screening('00000000-0000-0000-0000-0000000d5e02') $$, '42501', null, 'anon cannot call the read function');
select throws_ok($$ select count(*) from public.talent_drug_screenings $$, '42501', null, 'anon cannot read the table');

select * from finish();
rollback;
