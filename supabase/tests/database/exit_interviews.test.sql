-- Exit interviews: flag gate, staff gate, no direct client access, validation, minimum-cohort summary,
-- no person identifiers in the table or the audit trail (pgTAP).
-- Needs 20290314000001_exit_interviews.sql applied.
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- ---- fixtures ---------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'hr-staff@test.dev'),
  ('00000000-0000-0000-0000-0000000000e2', 'not-staff@test.dev');
insert into profiles (id, email, role, is_staff, status, subscription_status) values
  ('00000000-0000-0000-0000-0000000000e1', 'hr-staff@test.dev', 'owner', true, 'active', 'active'),
  ('00000000-0000-0000-0000-0000000000e2', 'not-staff@test.dev', 'owner', false, 'active', 'active');

-- ---- 1. flag OFF: nothing is written, nothing is read ------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select is(
  (select public.staff_record_exit_interview(
     (date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['career_growth']) ->> 'reason'),
  'flag_off', 'record is refused while the flag is off');
select is((select public.staff_exit_interview_summary() ->> 'reason'), 'flag_off', 'summary is refused while the flag is off');
reset role;
select is((select count(*)::int from exit_interviews), 0, 'flag off: no row was written');

update feature_flags set enabled = true where key = 'hr_exit_interviews';

-- ---- 2. who may call ----------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e2', true);
set local role authenticated;
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$$,
  '42501', null::text, 'a non-staff user cannot record');
select throws_ok($$select public.staff_exit_interview_summary()$$, '42501', null::text, 'a non-staff user cannot read the summary');
select throws_ok($$select count(*) from public.exit_interviews$$, '42501', null::text, 'authenticated users have no direct SELECT on the table');
select throws_ok(
  $$insert into public.exit_interviews (period_start, role_family, tenure_band, departure_type, themes) values ((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$$,
  '42501', null::text, 'authenticated users have no direct INSERT on the table');
reset role;
set local role anon;
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$$,
  '42501', null::text, 'anonymous callers cannot record');
reset role;

-- ---- 3. staff records an outcome ----------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select is(
  (select public.staff_record_exit_interview(
     (date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['career_growth', 'workload_wellbeing']) ->> 'ok'),
  'true', 'staff can record an outcome');
select public.staff_record_exit_interview(
  (date_trunc('quarter', now() at time zone 'utc'))::date, 'leadership', 'over_3y', 'other',
  array['workload_wellbeing', 'career_growth', 'career_growth']);
reset role;
select is((select count(*)::int from exit_interviews), 2, 'two rows exist');
select is((select themes from exit_interviews where role_family = 'leadership'),
          array['career_growth', 'workload_wellbeing']::text[], 'duplicate themes collapse and are stored sorted');
select is((select count(*)::int from staff_audit_log where metadata ->> 'view' = 'exit_interview_record'), 2, 'each record writes one audit row');
select is((select count(*)::int from staff_audit_log
            where metadata ->> 'view' = 'exit_interview_record'
              and (select count(*) from jsonb_object_keys(metadata)) = 1), 2,
          'audit metadata holds only the view name (no themes, role, tenure or period)');

-- ---- 4. validation -------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['not_a_theme'])$$,
  '23514', null::text, 'unknown theme code is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array['compensation_benefits','career_growth','management_leadership','workload_wellbeing','role_clarity_scope','culture_inclusion'])$$,
  '23514', null::text, 'more than five themes is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', array[]::text[])$$,
  '23514', null::text, 'zero themes is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'voluntary', null)$$,
  '22023', null::text, 'NULL themes is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'astronaut', 'under_1y', 'voluntary', array['career_growth'])$$,
  '23514', null::text, 'unknown role family is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', '5_years', 'voluntary', array['career_growth'])$$,
  '23514', null::text, 'unknown tenure band is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview((date_trunc('quarter', now() at time zone 'utc'))::date, 'engineering', 'under_1y', 'fired', array['career_growth'])$$,
  '23514', null::text, 'unknown departure type is rejected');
select throws_ok(
  format($q$select public.staff_record_exit_interview(%L::date, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$q$,
         (date_trunc('quarter', now() at time zone 'utc') - interval '3 months')::date + 1),
  '23514', null::text, 'a period that is not a quarter start is rejected (no exact dates)');
select throws_ok(
  format($q$select public.staff_record_exit_interview(%L::date, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$q$,
         (date_trunc('quarter', now() at time zone 'utc') + interval '3 months')::date),
  '22023', null::text, 'a future quarter is rejected');
select throws_ok(
  $$select public.staff_record_exit_interview(null, 'engineering', 'under_1y', 'voluntary', array['career_growth'])$$,
  '22023', null::text, 'NULL period is rejected');
reset role;
select is((select count(*)::int from exit_interviews), 2, 'rejected calls wrote nothing');

-- ---- 5. summary: argument checks -----------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select throws_ok($$select public.staff_exit_interview_summary(0)$$, '22023', null::text, 'zero quarters is rejected');
select throws_ok($$select public.staff_exit_interview_summary(9)$$, '22023', null::text, 'more than eight quarters is rejected');
select throws_ok($$select public.staff_exit_interview_summary(null)$$, '22023', null::text, 'NULL quarters is rejected');
reset role;

-- ---- 6. summary: minimum cohort, completed quarters only ------------------------------
-- 4 rows in the last completed quarter (plus the 2 in-progress-quarter rows above, which never count).
insert into exit_interviews (period_start, role_family, tenure_band, departure_type, themes)
select (date_trunc('quarter', now() at time zone 'utc') - interval '3 months')::date,
       'support_success', '1_to_3y', 'voluntary', array['career_growth', 'workload_wellbeing']
from generate_series(1, 4);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select is((select (public.staff_exit_interview_summary() ->> 'suppressed')::boolean), true, 'four completed-quarter interviews are below the minimum cohort');
select is(
  (select (q.s -> 'interviews') is null and (q.s -> 'themes') is null from (select public.staff_exit_interview_summary() as s) q),
  true, 'a suppressed result reveals neither the count nor any theme');
reset role;

insert into exit_interviews (period_start, role_family, tenure_band, departure_type, themes)
values ((date_trunc('quarter', now() at time zone 'utc') - interval '3 months')::date,
        'support_success', '1_to_3y', 'voluntary', array['career_growth', 'tools_process']);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select is((select (public.staff_exit_interview_summary() ->> 'suppressed')::boolean), false, 'five completed-quarter interviews reach the minimum cohort');
select is((select (public.staff_exit_interview_summary() ->> 'interviews')::int), 5, 'the quarter in progress is excluded from the count');
select is((select jsonb_array_length(public.staff_exit_interview_summary() -> 'themes')), 1, 'only themes that reach the minimum are listed (5 of 5 yes; 4 and 1 no)');
select is((select public.staff_exit_interview_summary() -> 'themes' -> 0 ->> 'theme'), 'career_growth', 'the listed theme is the one present in all five');
select is((select (public.staff_exit_interview_summary() -> 'themes' -> 0 ->> 'interviews')::int), 5, 'its count is five');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.staff_exit_interview_summary()) as k),
  array['interviews', 'min_cohort', 'ok', 'suppressed', 'themes', 'window_from', 'window_to']::text[],
  'the summary has no breakdown by role, tenure or departure type');
reset role;

-- a row five quarters back is outside the default four-quarter window but inside eight quarters
insert into exit_interviews (period_start, role_family, tenure_band, departure_type, themes)
values ((date_trunc('quarter', now() at time zone 'utc') - interval '15 months')::date,
        'other', 'over_3y', 'voluntary', array['mission_strategy']);

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
set local role authenticated;
select is((select (public.staff_exit_interview_summary() ->> 'interviews')::int), 5, 'default window (4 quarters) excludes the older row');
select is((select (public.staff_exit_interview_summary(8) ->> 'interviews')::int), 6, 'an 8-quarter window includes it');
reset role;

select ok((select count(*) from staff_audit_log where metadata ->> 'view' = 'exit_interview_summary') > 0, 'summary reads are audited');
select is((select count(*)::int from staff_audit_log
            where metadata ->> 'view' = 'exit_interview_summary'
              and (select count(*) from jsonb_object_keys(metadata)) > 1), 0,
          'summary audit rows hold only the view name');

-- ---- 7. structure ---------------------------------------------------------------------
select is((select has_function_privilege('anon', 'public.staff_record_exit_interview(date, text, text, text, text[])', 'execute')), false, 'anon cannot execute record');
select is((select has_function_privilege('anon', 'public.staff_exit_interview_summary(integer)', 'execute')), false, 'anon cannot execute summary');
select is((select has_function_privilege('authenticated', 'public.staff_record_exit_interview(date, text, text, text, text[])', 'execute')), true, 'authenticated can execute record (the staff check is inside)');
select is((select has_function_privilege('authenticated', 'public.staff_exit_interview_summary(integer)', 'execute')), true, 'authenticated can execute summary (the staff check is inside)');
select is((select relrowsecurity from pg_class where oid = 'public.exit_interviews'::regclass), true, 'RLS is enabled');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'exit_interviews'), 0, 'no policies: only the definer functions reach the table');
select is(
  (select array_agg(column_name::text order by column_name::text) from information_schema.columns
    where table_schema = 'public' and table_name = 'exit_interviews'),
  array['departure_type', 'id', 'period_start', 'role_family', 'tenure_band', 'themes']::text[],
  'the table has no name, email, user id, free text or timestamp columns');

select * from finish();
rollback;
