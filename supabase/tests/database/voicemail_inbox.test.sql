-- voicemail_inbox: unified list ACL, tenant isolation, mark-heard, logged transcript reads, keyset paging, retention (pgTAP).
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

-- A = owner of tenant A, B = owner of tenant B, M1 = member of A with mailbox 101, M2 = member of A without mailbox
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vm-a@test.local'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vm-b@test.local'),
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vm-m1@test.local'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vm-m2@test.local');
-- invite acceptance gives members role 'member' (20260925000000_team_invite_tokens.sql)
update public.profiles set role = 'member' where id in ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2');
insert into public.team_members (id, account_owner_id, member_email, member_name, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000a1', 'vm-m1@test.local', 'M1', 'member', '00000000-0000-0000-0000-0000000000c1', 'active', '{}'),
  ('00000000-0000-0000-0000-00000000d0c2', '00000000-0000-0000-0000-0000000000a1', 'vm-m2@test.local', 'M2', 'member', '00000000-0000-0000-0000-0000000000c2', 'active', '{}');
insert into public.pbx_extensions (id, account_owner_id, user_id, extension, display_name) values
  ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', '101', 'M1');

insert into public.pbx_voicemails (id, account_owner_id, mailbox_extension_id, caller_phone, duration_seconds, storage_path, transcript, transcript_status, created_at) values
  ('00000000-0000-0000-0000-0000000f0001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-00000000e101', '+15550000001', 10, 'a/vm/1.mp3', 'hello', 'completed', '2029-04-10T10:00:00Z'),
  ('00000000-0000-0000-0000-0000000f0002', '00000000-0000-0000-0000-0000000000a1', null, '+15550000002', 10, 'a/vm/2.mp3', 'hello', 'completed', '2029-04-10T09:00:00Z'),
  ('00000000-0000-0000-0000-0000000f0003', '00000000-0000-0000-0000-0000000000b1', null, '+15550000003', 10, 'b/vm/3.mp3', 'hello', 'completed', '2029-04-10T08:00:00Z');
insert into public.calls (id, user_id, external_id, caller_phone, call_datetime, is_voicemail, transcript, recording_url) values
  ('00000000-0000-0000-0000-0000000ca001', '00000000-0000-0000-0000-0000000000a1', 'vapi:1', '+1555', '2029-04-10T07:00:00Z', true, 'secret', 'https://r/x'),
  ('00000000-0000-0000-0000-0000000ca002', '00000000-0000-0000-0000-0000000000a1', 'pbx:11111111-1111-4111-8111-111111111111', '+1555', '2029-04-10T06:00:00Z', true, 'secret', null),
  ('00000000-0000-0000-0000-0000000ca003', '00000000-0000-0000-0000-0000000000b1', 'vapi:2', '+1555', '2029-04-10T05:00:00Z', true, 'secret', 'https://r/y');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- ---------------------------------------------------------------- list: tenant + mailbox ACL
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.list_voicemail_inbox()), 3, 'owner A sees 2 PBX + 1 legacy voicemail');
select is((select count(*)::int from public.list_voicemail_inbox() where id = '00000000-0000-0000-0000-0000000ca002'), 0, 'PBX-mirrored calls row is not listed twice');
select is((select count(*)::int from public.list_voicemail_inbox() where id = '00000000-0000-0000-0000-0000000f0003'), 0, 'owner A never sees tenant B');
select is((select voicemail_unheard_count()), 3, 'unheard count counts both sources');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.list_voicemail_inbox()), 2, 'mailbox owner sees own mailbox + legacy');
select is((select count(*)::int from public.list_voicemail_inbox() where id = '00000000-0000-0000-0000-0000000f0002'), 0, 'mailbox owner does not see the general mailbox');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select is((select count(*)::int from public.list_voicemail_inbox()), 1, 'member without mailbox sees legacy only');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.list_voicemail_inbox()), 2, 'tenant B sees only its own');

reset role;
set local role anon;
select throws_ok($$select * from public.list_voicemail_inbox()$$, '42501', null, 'anon cannot list');
reset role;

-- ---------------------------------------------------------------- mark heard / unheard
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$select public.pbx_set_voicemail_listened('00000000-0000-0000-0000-0000000f0001', true)$$, '42501', null, 'member without that mailbox cannot mark');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.pbx_set_voicemail_listened('00000000-0000-0000-0000-0000000f0001', true)$$, '42501', null, 'other tenant cannot mark');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$select public.pbx_set_voicemail_listened('00000000-0000-0000-0000-0000000f0001', true)$$, 'mailbox owner can mark heard');
reset role;
select is((select listened_by from public.pbx_voicemails where id = '00000000-0000-0000-0000-0000000f0001'), '00000000-0000-0000-0000-0000000000c1'::uuid, 'listened_by is the caller');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.list_voicemail_inbox(30, null, null, true)), 2, 'unheard filter excludes heard');
select throws_ok($$update public.pbx_voicemails set listened_at = now() where id = '00000000-0000-0000-0000-0000000f0002'$$, '42501', null, 'clients cannot UPDATE pbx_voicemails directly');

-- ---------------------------------------------------------------- transcript read is authorised + logged
select is((select public.pbx_read_voicemail_transcript('00000000-0000-0000-0000-0000000f0002')), 'hello', 'owner reads transcript');
reset role;
select is((select count(*)::int from public.sensitive_read_log where target_table = 'pbx_voicemails' and target_id = '00000000-0000-0000-0000-0000000f0002'), 1, 'the read was logged once');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$select public.pbx_read_voicemail_transcript('00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'member without mailbox cannot read transcript');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.pbx_read_voicemail_transcript('00000000-0000-0000-0000-0000000f0001')$$, '42501', null, 'other tenant cannot read transcript');
select throws_ok($$select transcript from public.calls_safe$$, '42703', null, 'calls_safe has no transcript column');

-- ---------------------------------------------------------------- paging
reset role;
insert into public.pbx_voicemails (account_owner_id, caller_phone, storage_path, created_at)
  select '00000000-0000-0000-0000-0000000000a1', '+1555', 'a/p/' || g || '.mp3', '2029-04-11T10:00:00Z' from generate_series(1, 5) g;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from (
  with p1 as (select * from public.list_voicemail_inbox(2)),
       c1 as (select received_at, id from p1 order by received_at, id limit 1),
       p2 as (select l.* from public.list_voicemail_inbox(2, (select received_at from c1), (select id from c1)) l)
  select id from p1 union select id from p2) x), 4, 'two consecutive pages of 2 share no rows (ties on equal timestamps handled)');
select ok((select count(*) from public.list_voicemail_inbox(100000)) <= 100, 'limit is clamped to 100');

-- ---------------------------------------------------------------- retention (service role only)
reset role;
insert into public.pbx_voicemails (id, account_owner_id, storage_path, transcript, created_at) values
  ('00000000-0000-0000-0000-0000000f0099', '00000000-0000-0000-0000-0000000000a1', 'a/old.mp3', 'old', now() - interval '100 days');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select * from public.pbx_expired_voicemails(10)$$, '42501', null, 'clients cannot list expired voicemails');
select throws_ok($$select public.pbx_purge_voicemails(array['00000000-0000-0000-0000-0000000f0001'::uuid])$$, '42501', null, 'clients cannot purge');
reset role;
set local role service_role;
select ok(exists (select 1 from public.pbx_expired_voicemails(50) where id = '00000000-0000-0000-0000-0000000f0099'), '100-day-old voicemail is expired at the 90-day default');
select ok(not exists (select 1 from public.pbx_expired_voicemails(50) where id = '00000000-0000-0000-0000-0000000f0001'), 'fresh voicemail is not expired');
select is((select public.pbx_purge_voicemails(array['00000000-0000-0000-0000-0000000f0099'::uuid])), 1, 'purge marks one row');
select is((select public.pbx_purge_voicemails(array['00000000-0000-0000-0000-0000000f0099'::uuid])), 0, 'purge is idempotent');
reset role;
select ok((select storage_path is null and transcript is null and deleted_at is not null from public.pbx_voicemails where id = '00000000-0000-0000-0000-0000000f0099'), 'purge clears path + transcript and stamps deleted_at');
select throws_ok($$insert into public.pbx_settings (account_owner_id, voicemail_retention_days) values ('00000000-0000-0000-0000-0000000000a1', 3)$$, '23514', null, 'retention days are bounded (7..3650)');

select * from finish();
rollback;
