-- Competitor watch: staff-only RLS, column-level grants, machine-owned state, immutable URL, history uniqueness (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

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

-- ---------- structure (as the test superuser) ----------
select ok((select relrowsecurity from pg_class where oid = 'public.competitor_watch'::regclass), 'RLS is enabled on competitor_watch');
select ok((select relrowsecurity from pg_class where oid = 'public.competitor_watch_snapshots'::regclass), 'RLS is enabled on competitor_watch_snapshots');
select policies_are('public', 'competitor_watch',
  array['competitor_watch_staff_select', 'competitor_watch_staff_insert', 'competitor_watch_staff_update', 'competitor_watch_staff_delete'],
  'exactly the four staff policies exist on competitor_watch');
select policies_are('public', 'competitor_watch_snapshots', array['competitor_watch_snapshots_staff_select'],
  'snapshots have a staff SELECT policy and nothing else');
select ok(not has_table_privilege('anon', 'public.competitor_watch', 'SELECT'), 'anon has no SELECT on competitor_watch');
select ok(not has_table_privilege('anon', 'public.competitor_watch_snapshots', 'SELECT'), 'anon has no SELECT on snapshots');
select ok(not has_column_privilege('authenticated', 'public.competitor_watch', 'content_text', 'SELECT'), 'signed-in users cannot read content_text');
select ok(has_column_privilege('authenticated', 'public.competitor_watch', 'change_summary', 'SELECT'), 'signed-in users can read change_summary');
select ok(not has_column_privilege('authenticated', 'public.competitor_watch', 'last_status', 'UPDATE'), 'signed-in users cannot update last_status');
select ok(not has_column_privilege('authenticated', 'public.competitor_watch', 'content_hash', 'UPDATE'), 'signed-in users cannot update content_hash');
select ok(not has_column_privilege('authenticated', 'public.competitor_watch', 'source_url', 'UPDATE'), 'signed-in users cannot update source_url');
select ok(not has_table_privilege('authenticated', 'public.competitor_watch_snapshots', 'INSERT'), 'signed-in users cannot insert snapshots');
select ok(not has_table_privilege('authenticated', 'public.competitor_watch_snapshots', 'DELETE'), 'signed-in users cannot delete snapshots');

-- ---------- staff: inserts and write-time rules ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');

select lives_ok($$ insert into public.competitor_watch (competitor, source_url, source_kind)
  values ('  Rival Co ', ' https://rival.example/pricing ', 'pricing') $$, 'staff can add a page');
select lives_ok($$ insert into public.competitor_watch (competitor, source_url, source_kind)
  values ('Rival Co', 'https://rival.example/changelog', 'changelog') $$, 'staff can add a second page for the same competitor');

select is((select competitor from public.competitor_watch where source_url = 'https://rival.example/pricing'), 'Rival Co', 'competitor and URL are trimmed');
select is((select created_by from public.competitor_watch where source_url = 'https://rival.example/pricing'), '00000000-0000-0000-0000-0000000000c1'::uuid, 'created_by defaults to the caller');
select is((select enabled from public.competitor_watch where source_url = 'https://rival.example/pricing'), true, 'new pages are enabled');
select ok((select last_checked_at is null and last_status is null and content_hash is null from public.competitor_watch where source_url = 'https://rival.example/pricing'),
  'a new page has no state');

select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Dup', 'https://rival.example/pricing') $$,
  '23505', null, 'the same URL cannot be added twice');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Plain', 'http://rival.example/pricing') $$,
  '23514', null, 'http (not https) is rejected');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Creds', 'https://user:pw@rival.example/') $$,
  '23514', null, 'a URL with credentials is rejected');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Space', 'https://rival.example/a b') $$,
  '23514', null, 'a URL with whitespace is rejected');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('   ', 'https://blank.example/p') $$,
  '23514', null, 'a blank competitor is rejected');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url, source_kind) values ('Kind', 'https://kind.example/p', 'blog') $$,
  '23514', null, 'an unknown page type is rejected');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url, last_status) values ('Forge', 'https://forge.example/p', 'changed') $$,
  '42501', null, 'staff cannot set machine-owned state on insert');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url, created_by)
  values ('Spoof', 'https://spoof.example/p', '00000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'staff cannot attribute a row to someone else');

-- ---------- staff: updates ----------
select lives_ok($$ update public.competitor_watch set enabled = false, competitor = '  Rival Inc ' where source_url = 'https://rival.example/pricing' $$, 'staff can pause a page and rename the competitor');
select is((select enabled from public.competitor_watch where source_url = 'https://rival.example/pricing'), false, 'the page is paused');
select is((select competitor from public.competitor_watch where source_url = 'https://rival.example/pricing'), 'Rival Inc', 'competitor is trimmed on update');
select throws_ok($$ update public.competitor_watch set last_status = 'unchanged' where source_url = 'https://rival.example/pricing' $$,
  '42501', null, 'staff cannot write the machine-owned state');
select throws_ok($$ update public.competitor_watch set source_url = 'https://rival.example/other' where source_url = 'https://rival.example/pricing' $$,
  '42501', null, 'staff cannot change the URL (no column privilege)');

-- ---------- service role (no end user): machine-owned state, history, immutability ----------
reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

select lives_ok($$ update public.competitor_watch
  set last_checked_at = now(), last_status = 'first_snapshot', content_hash = repeat('a', 64), content_text = 'Starter $19', change_summary = 'Baseline recorded: 1 lines of text.'
  where source_url = 'https://rival.example/changelog' $$, 'the service role can write the state');
select is((select last_status from public.competitor_watch where source_url = 'https://rival.example/changelog'), 'first_snapshot', 'the state was stored');
select throws_ok($$ update public.competitor_watch set source_url = 'https://rival.example/moved' where source_url = 'https://rival.example/changelog' $$,
  '22023', 'source_url_immutable', 'not even the service role can change the URL');
select throws_ok($$ update public.competitor_watch set last_status = 'exploded' where source_url = 'https://rival.example/changelog' $$,
  '23514', null, 'an unknown status is rejected');
select throws_ok($$ update public.competitor_watch set content_hash = 'not-a-hash' where source_url = 'https://rival.example/changelog' $$,
  '23514', null, 'a malformed hash is rejected');

select lives_ok($$ insert into public.competitor_watch_snapshots (watch_id, previous_hash, content_hash, added_count, removed_count, diff, summary)
  select id, repeat('a', 64), repeat('b', 64), 1, 1, '{"added":["Pro $59"],"removed":["Pro $49"],"truncated":false}'::jsonb, '1 line added, 1 line removed.'
  from public.competitor_watch where source_url = 'https://rival.example/changelog' $$, 'the service role can record a change');
select throws_ok($$ insert into public.competitor_watch_snapshots (watch_id, previous_hash, content_hash, summary)
  select id, repeat('a', 64), repeat('b', 64), 'again' from public.competitor_watch where source_url = 'https://rival.example/changelog' $$,
  '23505', null, 'the same transition cannot be recorded twice');
select lives_ok($$ insert into public.competitor_watch_snapshots (watch_id, previous_hash, content_hash, summary)
  select id, repeat('b', 64), repeat('a', 64), 'reverted' from public.competitor_watch where source_url = 'https://rival.example/changelog' $$,
  'a change back to an earlier version is a new transition');

-- ---------- staff reads history ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.competitor_watch_snapshots), 2, 'staff can read the change history');
select is((select change_summary from public.competitor_watch where source_url = 'https://rival.example/changelog'), 'Baseline recorded: 1 lines of text.', 'staff can read the summary');
select throws_ok($$ select content_text from public.competitor_watch $$, '42501', null, 'staff cannot read the stored page text through the API');
select throws_ok($$ insert into public.competitor_watch_snapshots (watch_id, content_hash, summary)
  select id, repeat('c', 64), 'forged' from public.competitor_watch limit 1 $$, '42501', null, 'staff cannot forge history');

-- ---------- non-staff authenticated user (a customer account owner) ----------
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.competitor_watch), 0, 'a customer owner sees no watched pages');
select is((select count(*)::int from public.competitor_watch_snapshots), 0, 'a customer owner sees no history');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Forged', 'https://forged.example/p') $$,
  '42501', null, 'a customer owner cannot add a page');
select lives_ok($$ update public.competitor_watch set enabled = true $$, 'a customer owner update is filtered to zero rows (checked below)');
select lives_ok($$ delete from public.competitor_watch $$, 'a customer owner delete is filtered to zero rows (checked below)');

-- ---------- anon ----------
reset role;
select pg_temp.act_as_anon();
select throws_ok($$ select count(*) from public.competitor_watch $$, '42501', null, 'anon cannot read the pages');
select throws_ok($$ select count(*) from public.competitor_watch_snapshots $$, '42501', null, 'anon cannot read the history');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('Anon', 'https://anon.example/p') $$, '42501', null, 'anon cannot add a page');

-- ---------- untouched by the denied attempts; cascade; size cap ----------
reset role;
select set_config('request.jwt.claim.sub', '', true);
select is((select count(*)::int from public.competitor_watch), 2, 'denied writes changed nothing');
select is((select enabled from public.competitor_watch where source_url = 'https://rival.example/pricing'), false, 'the denied update left no trace');

insert into public.competitor_watch (competitor, source_url)
  select 'Bulk ' || g, 'https://bulk.example/p' || g from generate_series(1, 100 - (select count(*)::int from public.competitor_watch)) g;
select is((select count(*)::int from public.competitor_watch), 100, 'the list can hold 100 pages');
select throws_ok($$ insert into public.competitor_watch (competitor, source_url) values ('One too many', 'https://many.example/p') $$,
  '22023', 'competitor_watch_limit_reached', 'the 101st page is refused');

delete from public.competitor_watch where source_url = 'https://rival.example/changelog';
select is((select count(*)::int from public.competitor_watch_snapshots), 0, 'deleting a page deletes its history');

select * from finish();
rollback;
