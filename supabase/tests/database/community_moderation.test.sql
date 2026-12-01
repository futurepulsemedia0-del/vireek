-- Community moderation: report abuse, staff-only queue, hide/unhide, append-only audit (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'author@comm.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'reporter@comm.test'),
  ('00000000-0000-0000-0000-0000000000c1', 'staff@comm.test');
insert into public.profiles (id, role, is_staff) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner', false),
  ('00000000-0000-0000-0000-0000000000b1', 'owner', false),
  ('00000000-0000-0000-0000-0000000000c1', 'owner', true)
on conflict (id) do update set role = excluded.role, is_staff = excluded.is_staff;

insert into public.community_threads (id, category_id, author_id, author_name, title, body)
values ('00000000-0000-0000-0000-00000000f001', (select id from public.community_categories where slug = 'general'),
        '00000000-0000-0000-0000-0000000000a1', 'Author', 'Spammy question', 'buy followers now');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- reporter
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select isnt(public.report_community_content('thread', '00000000-0000-0000-0000-00000000f001', 'spam', 'casino'), null, 'a member can report someone else''s thread');
select is((select count(*)::int from public.community_reports), 1, 'reporter sees their own report');
select is(public.report_community_content('thread', '00000000-0000-0000-0000-00000000f001', 'spam'), (select id from public.community_reports limit 1), 'repeat report returns the same report (idempotent)');
select is((select count(*)::int from public.community_reports), 1, 'no duplicate row created');
select throws_ok($$ select public.report_community_content('thread', '00000000-0000-0000-0000-00000000f001', 'bogus') $$, 'P0001', 'Invalid reason', 'invalid reason is rejected');
select throws_ok($$ insert into public.community_reports (target_type, target_id, thread_id, reporter_id, reason) values ('thread', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000b1', 'spam') $$, '42501', null, 'no direct insert into community_reports');
select throws_ok($$ select public.community_moderation_queue() $$, '42501', 'forbidden', 'non-staff cannot read the queue');
select throws_ok($$ select public.set_community_content_hidden('thread', '00000000-0000-0000-0000-00000000f001', true, 'x') $$, '42501', 'forbidden', 'non-staff cannot hide content');

-- author cannot report own content
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.report_community_content('thread', '00000000-0000-0000-0000-00000000f001', 'spam') $$, 'P0001', 'You cannot report your own content', 'authors cannot report their own content');

-- staff
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is(jsonb_array_length(public.community_moderation_queue()), 1, 'staff sees one open report');
select is((public.community_moderation_queue())->0->>'reason', 'spam', 'queue row carries the reason');
select is((public.community_moderation_metrics(30))->>'open_reports', '1', 'metrics count open reports');
select lives_ok($$ select public.resolve_community_report((select id from public.community_reports limit 1), 'actioned', true, 'spam link') $$, 'staff can resolve with hide');
select is((select status from public.community_reports limit 1), 'actioned', 'report is actioned');
select throws_ok($$ select public.resolve_community_report((select id from public.community_reports limit 1), 'dismissed', false, null) $$, 'P0001', 'Report already resolved', 'cannot resolve twice');
select is((select count(*)::int from public.community_moderation_actions), 2, 'hide + report_actioned are both audited');

-- visibility after hide
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.community_threads where id = '00000000-0000-0000-0000-00000000f001'), 0, 'hidden thread is invisible to other members');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.community_threads where id = '00000000-0000-0000-0000-00000000f001'), 1, 'hidden thread is still visible to its author');

-- audit is append-only
reset role;
select throws_ok($$ update public.community_moderation_actions set note = 'tampered' $$, '42501', 'community_moderation_actions is append-only', 'audit rows cannot be edited');

select * from finish();
rollback;
