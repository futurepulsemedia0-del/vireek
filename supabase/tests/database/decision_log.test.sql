-- Decision log: staff-only RLS, server-side versioning, append-only, constraints and the "current" view (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test')
on conflict (id) do nothing;
insert into public.profiles (id, plan, created_at, is_staff) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true),
  ('00000000-0000-0000-0000-0000000000a1', 'pro', now() - interval '60 days', false)
on conflict (id) do update set is_staff = excluded.is_staff;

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
select ok((select relrowsecurity from pg_class where oid = 'public.decision_log_entries'::regclass), 'RLS is enabled on decision_log_entries');
select policies_are('public', 'decision_log_entries',
  array['decision_log_entries_staff_select', 'decision_log_entries_staff_insert'],
  'exactly the staff SELECT and INSERT policies exist (no UPDATE/DELETE policy)');
select ok(not has_table_privilege('anon', 'public.decision_log_entries', 'SELECT'), 'anon has no SELECT on the table');
select ok(not has_table_privilege('anon', 'public.decision_log_entries', 'INSERT'), 'anon has no INSERT on the table');
select ok(not has_table_privilege('authenticated', 'public.decision_log_entries', 'UPDATE'), 'authenticated has no UPDATE privilege');
select ok(not has_table_privilege('authenticated', 'public.decision_log_entries', 'DELETE'), 'authenticated has no DELETE privilege');
select ok((select coalesce(reloptions @> array['security_invoker=true'], false) from pg_class where oid = 'public.decision_log_current'::regclass),
  'the current view runs with the caller''s rights (security_invoker)');
select throws_ok($$ truncate public.decision_log_entries $$, '42501', null, 'TRUNCATE is blocked by the append-only trigger, even for the superuser');

-- ---------- staff: versioning and normalisation ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');

select lives_ok($$ insert into public.decision_log_entries
  (decision_id, version, title, context, decision, alternatives, decider, decided_on, status, adr_path, created_by)
  values ('d0000000-0000-0000-0000-000000000001', 99, '  Use RLS  ', 'Context text', 'We will use RLS.', '   ', 'OWNER_PLATFORM', '2026-01-10', 'accepted',
          'docs/adr/0003-decision-log-requires-evidence-links.md', '00000000-0000-0000-0000-0000000000a1') $$,
  'staff can insert a first version');
select is((select version from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001'), 1,
  'the first version is 1 even if the client sent 99');
select is((select title from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001'), 'Use RLS', 'title is trimmed');
select is((select alternatives from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001'), null::text, 'a blank alternatives field is stored as NULL');
select is((select created_by from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001'), '00000000-0000-0000-0000-0000000000c1'::uuid,
  'created_by is the caller, not the value the client sent');

select lives_ok($$ insert into public.decision_log_entries
  (decision_id, title, context, decision, decider, decided_on, status, change_note)
  values ('d0000000-0000-0000-0000-000000000001', 'Use RLS', 'Context text', 'We will use RLS and tests.', 'OWNER_PLATFORM', '2026-02-01', 'superseded', 'Status changed') $$,
  'staff can add a second version of the same decision');
select is((select max(version) from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001'), 2, 'the second version is 2');
select is((select count(*)::int from public.decision_log_entries where decision_id = 'd0000000-0000-0000-0000-000000000001' and version = 1 and status = 'accepted'), 1,
  'version 1 is unchanged');
select is((select version from public.decision_log_current where decision_id = 'd0000000-0000-0000-0000-000000000001'), 2, 'the current view shows the latest version');
select is((select version_count from public.decision_log_current where decision_id = 'd0000000-0000-0000-0000-000000000001'), 2, 'the current view counts the versions');

select lives_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('Second decision', 'Context', 'We will do it.', 'OWNER_PRODUCT', '2026-03-01', 'proposed') $$,
  'staff can insert a decision without giving a decision_id');
select is((select count(*)::int from public.decision_log_current), 2, 'two decisions are current (one row per decision)');

select throws_ok($$ update public.decision_log_entries set title = 'x' $$, '42501', null, 'UPDATE is rejected');
select throws_ok($$ delete from public.decision_log_entries $$, '42501', null, 'DELETE is rejected');

-- ---------- staff: integrity constraints ----------
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('R', 'c', 'd', 'x', '2026-03-01', 'reversed') $$, '23514', null, 'a reversed decision needs a reversal date');
select lives_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status, reversal_date)
  values ('R2', 'c', 'd', 'x', '2026-03-01', 'reversed', '2026-04-01') $$, 'a reversed decision with a reversal date is accepted');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status, adr_path)
  values ('P1', 'c', 'd', 'x', '2026-03-01', 'proposed', '../etc/passwd.md') $$, '23514', null, 'a path outside docs/adr is rejected');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status, adr_path)
  values ('P2', 'c', 'd', 'x', '2026-03-01', 'proposed', 'docs/adr/sub/x.md') $$, '23514', null, 'a nested ADR path is rejected');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status, adr_path)
  values ('P3', 'c', 'd', 'x', '2026-03-01', 'proposed', 'docs/adr/x.txt') $$, '23514', null, 'a non-markdown ADR path is rejected');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('S1', 'c', 'd', 'x', '2026-03-01', 'maybe') $$, '23514', null, 'an unknown status is rejected');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('   ', 'c', 'd', 'x', '2026-03-01', 'proposed') $$, '23514', null, 'a blank title is rejected');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('D1', 'c', 'd', 'x', '2019-12-31', 'proposed') $$, '23514', null, 'a decision date before 2020 is rejected');

-- ---------- non-staff and anonymous ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.decision_log_entries), 0, 'a non-staff account sees no rows');
select is((select count(*)::int from public.decision_log_current), 0, 'a non-staff account sees no rows through the view');
select throws_ok($$ insert into public.decision_log_entries (title, context, decision, decider, decided_on, status)
  values ('Nope', 'c', 'd', 'x', '2026-03-01', 'proposed') $$, '42501', null, 'a non-staff account cannot insert');

select pg_temp.act_as_anon();
select throws_ok($$ select count(*) from public.decision_log_entries $$, '42501', null, 'anon cannot read the table');

select * from finish();
rollback;
