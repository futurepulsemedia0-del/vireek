-- HR worker-classification reviews (pgTAP): owner-only access, RPC validation, append-only history,
-- latest-review view, idempotent annual reminder, no-leak notification text.
-- Migration under test: 20290312000000_hr_worker_classification_reviews.sql
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Review dates differ on purpose: now() is constant inside one transaction, so same-day rows would tie.
-- ---------------------------------------------------------------- fixtures --
-- O owner, M admin team member (can_manage_team — still NOT allowed in), X owner of ANOTHER account.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000c1a01', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000c1a02', 'admin@acme.test'),
  ('00000000-0000-0000-0000-0000000c1b01', 'owner@other.test');

update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000c1a02';

insert into public.team_members (id, account_owner_id, member_email, member_name, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-0000000c1c02', '00000000-0000-0000-0000-0000000c1a01', 'admin@acme.test', 'Ada Admin', 'admin',
   '00000000-0000-0000-0000-0000000c1a02', 'active', '{"can_manage_team": true, "can_view_billing": true}');

insert into public.employees (id, user_id, full_name, active) values
  ('00000000-0000-0000-0000-0000000c1e01', '00000000-0000-0000-0000-0000000c1a01', 'Emma Employee', true),
  ('00000000-0000-0000-0000-0000000c1e02', '00000000-0000-0000-0000-0000000c1a01', 'Carl Contractor', true),
  ('00000000-0000-0000-0000-0000000c1e03', '00000000-0000-0000-0000-0000000c1a01', 'Ines Inactive', false),
  ('00000000-0000-0000-0000-0000000c1e09', '00000000-0000-0000-0000-0000000c1b01', 'Other Account Person', true);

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
begin
  perform set_config('role', 'postgres', true);
end $$;

-- --------------------------------------------------------------- structure --
select ok((select relrowsecurity from pg_class where oid = 'public.hr_classification_reviews'::regclass), 'reviews: RLS enabled');
select ok(not has_table_privilege('authenticated', 'public.hr_classification_reviews', 'insert'), 'no client INSERT');
select ok(not has_table_privilege('authenticated', 'public.hr_classification_reviews', 'update'), 'no client UPDATE');
select ok(not has_table_privilege('authenticated', 'public.hr_classification_reviews', 'delete'), 'no client DELETE');
select ok(not has_table_privilege('anon', 'public.hr_classification_reviews', 'select'), 'anon cannot read the table');
select ok(not has_table_privilege('anon', 'public.hr_classification_current', 'select'), 'anon cannot read the view');
select ok(not has_function_privilege('anon', 'public.hr_record_classification_review(uuid, text, text, jsonb, date, date, text)', 'execute'), 'anon cannot record a review');
select ok(not has_function_privilege('anon', 'public.hr_notify_due_classification_reviews()', 'execute'), 'anon cannot send reminders');
select ok(not exists (
  select 1 from information_schema.columns
   where table_schema = 'public' and table_name = 'hr_classification_reviews'
     and column_name ~* '(score|points|weight|result|determination|outcome|verdict)'
), 'no column can hold a score, weight or determination');

-- ------------------------------------------------------------ owner records --
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a01');
select set_config('t.r1', public.hr_record_classification_review(
  '00000000-0000-0000-0000-0000000c1e01', 'employee', 'Hourly, company truck, set schedule.',
  '{"schedule_set_by_business":"yes","serves_other_customers":"no","open_ended":"unsure"}'::jsonb, current_date - 10)::text, true);
select ok(current_setting('t.r1')::uuid is not null, 'owner can record a review');
select is((select next_review_due from public.hr_classification_reviews where id = current_setting('t.r1')::uuid),
  (current_date - 10 + interval '1 year')::date, 'next review defaults to 12 months after the review date');
select is((select recorded_by from public.hr_classification_reviews where id = current_setting('t.r1')::uuid),
  '00000000-0000-0000-0000-0000000c1a01'::uuid, 'recorded_by is the caller');
select is((select factors ->> 'open_ended' from public.hr_classification_reviews where id = current_setting('t.r1')::uuid),
  'unsure', 'checklist answers are stored as given');

select lives_ok($$ select public.hr_record_classification_review(
  '00000000-0000-0000-0000-0000000c1e01', 'needs_advice', 'Unsure after the role changed.', '{}'::jsonb, current_date, current_date + 90) $$,
  'owner can record a shorter next-review date');
select is((select recorded_status from public.hr_classification_current where employee_id = '00000000-0000-0000-0000-0000000c1e01'),
  'needs_advice', 'the current view returns the latest review');
select is((select count(*)::int from public.hr_classification_reviews where employee_id = '00000000-0000-0000-0000-0000000c1e01'),
  2, 'older reviews are kept as history');

-- ------------------------------------------------------------- validation --
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'w2', 'x', '{}'::jsonb, current_date) $$,
  '22023', 'hr_invalid_classification_status', 'unknown status is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', '   ', '{}'::jsonb, current_date) $$,
  '22023', 'hr_basis_required', 'a blank basis is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', repeat('x', 1001), '{}'::jsonb, current_date) $$,
  '22023', 'hr_basis_required', 'a basis over 1000 characters is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{"Bad Key":"yes"}'::jsonb, current_date) $$,
  '22023', 'hr_invalid_factors', 'a malformed factor key is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{"open_ended":"maybe"}'::jsonb, current_date) $$,
  '22023', 'hr_invalid_factors', 'an answer other than yes / no / unsure is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '[1]'::jsonb, current_date) $$,
  '22023', 'hr_invalid_factors', 'factors must be a JSON object');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date + 5) $$,
  '22023', 'hr_invalid_review_date', 'a review date in the future is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date - 400) $$,
  '22023', 'hr_invalid_review_date', 'a review date more than a year back is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date, current_date) $$,
  '22023', 'hr_invalid_next_review', 'next review on the review date is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date, current_date + 400) $$,
  '22023', 'hr_invalid_next_review', 'next review more than 366 days out is rejected');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e09', 'employee', 'x', '{}'::jsonb, current_date) $$,
  'P0002', 'hr_employee_not_found', 'an employee of another account is not found');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e03', 'employee', 'x', '{}'::jsonb, current_date) $$,
  'P0002', 'hr_employee_not_found', 'an inactive employee is not found');

-- -------------------------------------------------- history is append-only --
select throws_ok($$ update public.hr_classification_reviews set basis_note = 'edited' $$,
  '42501', null, 'the owner cannot UPDATE a review directly');
select throws_ok($$ delete from public.hr_classification_reviews $$,
  '42501', null, 'the owner cannot DELETE a review directly');
select pg_temp.act_as_super();
select throws_ok($$ update public.hr_classification_reviews set basis_note = 'edited' where id = current_setting('t.r1')::uuid $$,
  '42501', 'hr_class_review_immutable', 'even a privileged UPDATE cannot change a recorded review');
select throws_ok($$ update public.hr_classification_reviews set recorded_status = 'contractor' where id = current_setting('t.r1')::uuid $$,
  '42501', 'hr_class_review_immutable', 'the recorded status is immutable');
select lives_ok($$ update public.hr_classification_reviews set reminder_sent_at = now() where id = current_setting('t.r1')::uuid $$,
  'reminder_sent_at is the one column that may change');
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a01');

-- ----------------------------------------------------------- access control --
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a02');
select is((select count(*)::int from public.hr_classification_reviews), 0, 'an admin team member sees no classification rows');
select is((select count(*)::int from public.hr_classification_current), 0, 'an admin team member sees nothing in the view');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date) $$,
  '42501', 'hr_forbidden', 'an admin team member cannot record a review');
select throws_ok($$ select public.hr_notify_due_classification_reviews() $$, '42501', 'hr_forbidden', 'an admin team member cannot trigger reminders');

select pg_temp.act_as('00000000-0000-0000-0000-0000000c1b01');
select is((select count(*)::int from public.hr_classification_reviews), 0, 'another account owner sees none of these rows');
select throws_ok($$ select public.hr_record_classification_review('00000000-0000-0000-0000-0000000c1e01', 'employee', 'x', '{}'::jsonb, current_date) $$,
  'P0002', 'hr_employee_not_found', 'another owner cannot record against this account''s employee');

select pg_temp.act_as_anon();
select throws_ok($$ select count(*) from public.hr_classification_reviews $$, '42501', null, 'anon cannot read the table');
select throws_ok($$ select public.hr_notify_due_classification_reviews() $$, '42501', null, 'anon cannot call the reminder function');

-- ----------------------------------------------------------------- reminder --
select pg_temp.act_as('00000000-0000-0000-0000-0000000c1a01');
-- e2: reviewed a year ago, next review in 5 days => within the 14-day reminder window.
select public.hr_record_classification_review(
  '00000000-0000-0000-0000-0000000c1e02', 'contractor', 'Own tools, own customers, signed agreement.', '{}'::jsonb,
  current_date - 360, current_date + 5);
-- e1 is NOT due: its latest review (needs_advice) is due in 90 days.
select is(public.hr_notify_due_classification_reviews(), 1, 'one reminder is created for the one review inside the window');
select is(public.hr_notify_due_classification_reviews(), 0, 'the reminder is idempotent: calling again creates nothing');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000c1a01' and type = 'hr_classification_review_due'),
  1, 'exactly one notification row exists');
select ok((select message ~ 'Carl Contractor' from public.notifications where user_id = '00000000-0000-0000-0000-0000000c1a01' and type = 'hr_classification_review_due'),
  'the notification names the employee');
select ok((select message !~* '(contractor recorded|employee recorded|needs advice|1099|w-?2)' and title !~* '(contractor|employee|1099|w-?2)'
             from public.notifications where user_id = '00000000-0000-0000-0000-0000000c1a01' and type = 'hr_classification_review_due'),
  'the notification never states the recorded status');
select is((select action_url from public.notifications where user_id = '00000000-0000-0000-0000-0000000c1a01' and type = 'hr_classification_review_due'),
  '/dashboard/hr?tab=classification', 'the notification links to the Classification tab');
select is((select count(*)::int from public.notifications where user_id = '00000000-0000-0000-0000-0000000c1b01' and type = 'hr_classification_review_due'),
  0, 'nothing is sent to another account');

-- A newer review replaces the due date used for reminders (older rows never trigger one).
select public.hr_record_classification_review(
  '00000000-0000-0000-0000-0000000c1e02', 'contractor', 'Re-reviewed.', '{}'::jsonb, current_date);
select is((select next_review_due from public.hr_classification_current where employee_id = '00000000-0000-0000-0000-0000000c1e02'),
  (current_date + interval '1 year')::date, 'the latest review now carries the new due date');

select * from finish();
rollback;
