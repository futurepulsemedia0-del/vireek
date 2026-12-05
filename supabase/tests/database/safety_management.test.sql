-- Safety management core: RLS, tenant isolation, immutability, idempotency, OSHA masking (pgTAP).
-- Run with:  supabase test db        (NOT RUN in the authoring environment: no Postgres available there)
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

-- ---- fixtures ---------------------------------------------------------------
-- a1 owner (tenant A), a3 technician on the job, a4 technician NOT on the job, b1 owner of tenant B
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@sm.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'tech@sm.test'),
  ('00000000-0000-0000-0000-0000000000a4', 'other-tech@sm.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@other-sm.test');

insert into public.team_members (id, account_owner_id, member_email, member_name, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', 'tech@sm.test', 'Tom Tech', 'technician', '00000000-0000-0000-0000-0000000000a3', 'active', '{}'),
  ('00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000a1', 'other-tech@sm.test', 'Olga Other', 'technician', '00000000-0000-0000-0000-0000000000a4', 'active', '{}');

insert into public.jobs (id, user_id, customer_name, address, assigned_technician_id, job_status, scheduled_datetime) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'Cust A', '1 Main St', '00000000-0000-0000-0000-0000000000c3', 'completed', now()),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000b1', 'Cust B', '9 Other St', null, 'scheduled', now());

-- ---- structure ---------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.safety_meetings'::regclass), 'meetings have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.job_hazard_analyses'::regclass), 'JHAs have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.safety_incident_osha_records'::regclass), 'OSHA records have RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.safety_export_log'::regclass), 'export log has RLS');
select ok(public.safety_risk_rank('high') > public.safety_risk_rank('medium') and public.safety_risk_rank('x') is null, 'risk ranking');

-- ---- meetings: technicians cannot create, owner can, sign-in is idempotent ----------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
set local role authenticated;
select throws_ok($$select public.safety_meeting_create('{"title":"Ladder safety"}'::jsonb)$$, '42501', null, 'a technician cannot create a meeting');
select throws_ok($$insert into public.safety_meetings (user_id, title, held_at, created_by) values ('00000000-0000-0000-0000-0000000000a1','Direct write',now(),'00000000-0000-0000-0000-0000000000a3')$$, '42501', null, 'clients cannot write meetings directly');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
create temp table _m as select (public.safety_meeting_create('{"title":"Ladder safety","meeting_type":"toolbox_talk"}'::jsonb)) as r;
select ok((select (r ->> 'success')::boolean from _m), 'owner creates a meeting');
select throws_ok($$select public.safety_meeting_create('{"title":"x"}'::jsonb)$$, '22023', null, 'short title is refused');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
set local role authenticated;
select ok((public.safety_meeting_sign_in((select (r ->> 'id')::uuid from _m)) ->> 'success')::boolean, 'technician signs in');
create temp table _sig1 as select signed_at from public.safety_meeting_attendees limit 1;
select ok((public.safety_meeting_sign_in((select (r ->> 'id')::uuid from _m)) ->> 'success')::boolean, 'signing twice does not fail');
select is((select count(*)::int from public.safety_meeting_attendees), 1, 'signing twice keeps one row');
select is((select signed_at from public.safety_meeting_attendees limit 1), (select signed_at from _sig1), 'the first signature time is kept');
reset role;

-- another technician only sees their own attendance rows (none)
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
set local role authenticated;
select is((select count(*)::int from public.safety_meeting_attendees), 0, 'a colleague cannot read other people''s attendance');
select is((select count(*)::int from public.safety_meetings), 1, 'a colleague can see the company meeting to sign in');
reset role;

-- tenant B sees nothing of tenant A
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
select is((select count(*)::int from public.safety_meetings), 0, 'cross-tenant: meetings are invisible');
reset role;

-- closing freezes attendance
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select ok((public.safety_meeting_close((select (r ->> 'id')::uuid from _m)) ->> 'success')::boolean, 'owner closes the meeting');
select is((public.safety_meeting_close((select (r ->> 'id')::uuid from _m)) ->> 'already_closed'), 'true', 'closing twice is idempotent');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
set local role authenticated;
select throws_ok($$select public.safety_meeting_sign_in((select id from public.safety_meetings limit 1))$$, '55000', null, 'cannot sign in to a closed meeting');
reset role;

-- ---- JHA: only people on the job, validation, lock, review, revision --------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
set local role authenticated;
select throws_ok($$select public.jha_save('{"job_id":"00000000-0000-0000-0000-0000000000d1","task_description":"Replace fan motor","items":[]}'::jsonb)$$, '42501', null, 'a technician not on the job cannot write its JHA');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
set local role authenticated;
select throws_ok($$select public.jha_save('{"job_id":"00000000-0000-0000-0000-0000000000d2","task_description":"Replace fan motor","items":[]}'::jsonb)$$, 'P0002', null, 'another tenant''s job is not found');
select throws_ok($$select public.jha_save('{"job_id":"00000000-0000-0000-0000-0000000000d1","task_description":"Replace fan motor","items":[{"hazard":"Live panel","control":"Lock out","control_type":"elimination","risk_before":"low","risk_after":"high"}]}'::jsonb)$$, '22023', null, 'residual higher than initial is refused');
create temp table _j as select public.jha_save('{"job_id":"00000000-0000-0000-0000-0000000000d1","task_description":"Replace fan motor","ppe_required":["Gloves"],"items":[{"hazard":"Live panel","control":"Lock out and tag","control_type":"elimination","risk_before":"high","risk_after":"high"}]}'::jsonb) as r;
select is((select (r ->> 'revision')::int from _j), 1, 'first save creates revision 1');
select is((public.jha_save('{"job_id":"00000000-0000-0000-0000-0000000000d1","task_description":"Replace fan motor v2","items":[{"hazard":"Live panel","control":"Lock out and tag","control_type":"elimination","risk_before":"high","risk_after":"low"}]}'::jsonb) ->> 'id'), (select r ->> 'id' from _j), 'saving again updates the same draft');
select is((public.jha_sign((select (r ->> 'id')::uuid from _j)) ->> 'needs_review'), 'false', 'signing locks the JHA (residual low: no review needed)');
select is((public.jha_sign((select (r ->> 'id')::uuid from _j)) ->> 'already_signed'), 'true', 'signing twice is idempotent');
select throws_ok($$update public.job_hazard_analyses set task_description = 'tampered task text' where status = 'signed'$$, '42501', null, 'clients cannot edit a signed JHA');
reset role;

-- the guard trigger blocks even a privileged edit of a signed JHA
select throws_ok($$update public.job_hazard_analyses set task_description = 'tampered task text' where status = 'signed'$$, '55000', null, 'a signed JHA cannot be edited even by a privileged role');
select throws_ok($$delete from public.job_hazard_analysis_signoffs$$, null, null, 'sign-offs are append-only');

-- JHA visibility: not on the job / other tenant = invisible
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a4', true);
set local role authenticated;
select is((select count(*)::int from public.job_hazard_analyses), 0, 'a technician not on the job cannot read its JHA');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
set local role authenticated;
select is((select count(*)::int from public.job_hazard_analyses), 0, 'cross-tenant: JHAs are invisible');
reset role;

-- ---- OSHA: managers only, masking, logging ---------------------------------------
insert into public.safety_incidents (id, user_id, category, severity, occurred_at, description)
values ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'injury', 'high', '2026-03-04 12:00+00', 'Cut on left hand from sheet metal');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
set local role authenticated;
select throws_ok($$select public.safety_osha_set_record('{"incident_id":"00000000-0000-0000-0000-0000000000f1","determination":"pending"}'::jsonb)$$, '42501', null, 'a technician cannot set OSHA records');
select throws_ok($$select public.safety_osha300_rows(2026)$$, '42501', null, 'a technician cannot export the OSHA log');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;
select throws_ok($$select public.safety_osha_set_record('{"incident_id":"00000000-0000-0000-0000-0000000000f1","determination":"recordable","outcome":"days_away","injury_type":"injury","employee_name":"Ann Lee","days_away":0}'::jsonb)$$, '22023', null, 'days away needs at least one day');
select ok((public.safety_osha_set_record('{"incident_id":"00000000-0000-0000-0000-0000000000f1","determination":"recordable","outcome":"days_away","injury_type":"injury","employee_name":"Ann Lee","days_away":3,"privacy_case":true}'::jsonb) ->> 'success')::boolean, 'owner records a recordable case');
select is((public.safety_osha300_rows(2026) -> 'rows' -> 0 ->> 'employee_name'), 'Privacy Case', 'privacy case name is masked by the database');
select is((select count(*)::int from public.safety_export_log), 1, 'every export is logged');
reset role;

select * from finish();
rollback;
