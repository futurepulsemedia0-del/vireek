-- Call routing runtime (pgTAP): server-side validation, publish/rollback RPCs, guard on `published`, append-only history,
-- audit, tenant isolation, active-member gate, decision log privileges, erase_user_rows column, territories permission gate.
-- Run with:  supabase test db        (NOT RUN in the environment that produced this file: no Supabase CLI / Postgres there.
-- The same scenarios ARE executed, against stand-in auth/profile tables, by scripts/db-tests/call-routing-runtime.pglite.mjs.)
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- fixtures: account A (owner oA, manager mA with can_manage_numbers, pending member pA, technician tA), account B (owner oB)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000c0a1', 'owner-a@crrt.test'),
  ('00000000-0000-0000-0000-00000000c0a2', 'mgr-a@crrt.test'),
  ('00000000-0000-0000-0000-00000000c0a3', 'pending-a@crrt.test'),
  ('00000000-0000-0000-0000-00000000c0a4', 'tech-a@crrt.test'),
  ('00000000-0000-0000-0000-00000000c0b1', 'owner-b@crrt.test')
on conflict (id) do nothing;
insert into profiles (id, email, role) values
  ('00000000-0000-0000-0000-00000000c0a1', 'owner-a@crrt.test', 'owner'),
  ('00000000-0000-0000-0000-00000000c0b1', 'owner-b@crrt.test', 'owner')
on conflict (id) do update set role = excluded.role;
-- members must resolve through team_members, never through a profile of their own
delete from profiles where id in ('00000000-0000-0000-0000-00000000c0a2', '00000000-0000-0000-0000-00000000c0a3', '00000000-0000-0000-0000-00000000c0a4');
insert into team_members (id, account_owner_id, member_email, member_name, member_phone, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000c0a1', 'mgr-a@crrt.test', 'Maria', '+15125550101', 'admin', '00000000-0000-0000-0000-00000000c0a2', 'active', '{"can_manage_numbers": true}'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000c0a1', 'pending-a@crrt.test', 'Pat', null, 'dispatcher', '00000000-0000-0000-0000-00000000c0a3', 'pending', '{"can_manage_numbers": true}'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-00000000c0a1', 'tech-a@crrt.test', 'Tess', '+15125550103', 'technician', '00000000-0000-0000-0000-00000000c0a4', 'active', '{}');

-- ---- 1. structure / privileges -------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'public.call_routing_versions'::regclass), 'RLS on call_routing_versions');
select ok((select relrowsecurity from pg_class where oid = 'public.call_routing_decisions'::regclass), 'RLS on call_routing_decisions');
select ok(not has_table_privilege('authenticated', 'public.call_routing_versions', 'insert'), 'clients cannot write history');
select ok(not has_table_privilege('authenticated', 'public.call_routing_versions', 'delete'), 'clients cannot delete history');
select ok(not has_table_privilege('authenticated', 'public.call_routing_decisions', 'insert'), 'clients cannot write the decision log');
select has_column('public', 'call_routing_versions', 'user_id', 'user_id exposed so erase_user_rows() covers history');
select has_column('public', 'call_routing_decisions', 'user_id', 'user_id exposed so erase_user_rows() covers decisions');
select has_column('public', 'call_routing_configs', 'user_id', 'user_id exposed so erase_user_rows() covers configs');
select is((select count(*)::int from public.feature_flags where key in ('call_routing_runtime', 'call_routing_live', 'call_routing_preai') and enabled), 0, 'all three flags ship OFF');
select ok(public.pbx_valid_destination('{"type":"routing"}'::jsonb), 'PBX accepts the routing destination');
select ok(not public.pbx_valid_destination('{"type":"nonsense"}'::jsonb), 'PBX still rejects unknown destination types');

-- ---- 2. authorization ------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a4', true);
set local role authenticated;
select throws_ok($$select public.call_routing_publish('{}'::jsonb, 0)$$, '42501', null, 'technician cannot publish');
reset role;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a3', true);
set local role authenticated;
select throws_ok($$select public.call_routing_publish('{}'::jsonb, 0)$$, '42501', null, 'member with a pending invite cannot publish');
reset role;

-- ---- 3. validation + publish -----------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a2', true);
set local role authenticated;
select throws_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"America/Chicago","departments":[],"rules":[],"fallback":{"kind":"phone","phone":"5125550123","ringSeconds":20},"voicemail":{"greeting":"","transcribe":true}}'::jsonb, 0)$$,
  '22023', null, 'non-E.164 fallback number is rejected on the server');
select throws_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"Mars/Olympus","departments":[],"rules":[],"fallback":{"kind":"ai","ringSeconds":20},"voicemail":{"greeting":"","transcribe":true}}'::jsonb, 0)$$,
  '22023', null, 'unknown time zone is rejected');
select throws_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"America/Chicago","departments":[],"rules":[],"fallback":{"kind":"member","memberId":"00000000-0000-0000-0000-00000000dead","ringSeconds":20},"voicemail":{"greeting":"","transcribe":true}}'::jsonb, 0)$$,
  '22023', null, 'unknown team member is rejected');
select lives_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"America/Chicago","departments":[],"rules":[],"fallback":{"kind":"member","memberId":"00000000-0000-0000-0000-0000000000f1","ringSeconds":20},"voicemail":{"greeting":"v1","transcribe":true}}'::jsonb, 0)$$,
  'manager publishes a valid flow');
select throws_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"America/Chicago","departments":[],"rules":[],"fallback":{"kind":"ai","ringSeconds":20},"voicemail":{"greeting":"x","transcribe":true}}'::jsonb, 0)$$,
  '40001', null, 'stale expected version is a conflict');
select throws_ok($$update public.call_routing_configs set published = '{}'::jsonb$$, '42501', null, 'direct write of published is blocked');
select lives_ok($$update public.call_routing_configs set draft = draft || '{"voicemail":{"greeting":"draft","transcribe":true}}'::jsonb$$, 'draft saves still work');
select lives_ok(
  $$select public.call_routing_publish('{"schemaVersion":1,"timezone":"America/Chicago","departments":[],"rules":[],"fallback":{"kind":"ai","ringSeconds":20},"voicemail":{"greeting":"v2","transcribe":true}}'::jsonb, 1)$$,
  'second publish with the right version');
select lives_ok($$select public.call_routing_rollback(1, 2)$$, 'rollback to version 1 creates version 3');
select is((select published_version from public.call_routing_configs), 3, 'rollback is a new version');
select is((select count(*)::int from public.call_routing_versions), 3, 'history has three versions');
select is((select action from public.call_routing_versions where version = 3), 'rollback', 'version 3 is recorded as a rollback');
reset role;

-- ---- 4. audit + append-only ------------------------------------------------------------------
select is((select count(*)::int from public.audit_log where user_id = '00000000-0000-0000-0000-00000000c0a1' and action in ('call_routing.publish', 'call_routing.rollback')), 3, 'every publish/rollback is audited');
select throws_ok($$update public.call_routing_versions set version = version + 10$$, '42501', null, 'history cannot be updated');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a2', true);
select throws_ok($$delete from public.call_routing_versions$$, '42501', null, 'history cannot be deleted inside an end-user session');

-- ---- 5. tenant isolation -----------------------------------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0b1', true);
set local role authenticated;
select is((select count(*)::int from public.call_routing_versions), 0, 'account B sees no history of account A');
select is((select count(*)::int from public.call_routing_configs), 0, 'account B sees no config of account A');
reset role;

-- ---- 6. Advanced Routing: territory writes need the service-area permission ----------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a4', true);
set local role authenticated;
select throws_ok($$insert into public.territories (user_id, name, center_latitude, center_longitude) values ('00000000-0000-0000-0000-00000000c0a1', 'Hack', 0, 0)$$, '42501', null, 'technician cannot create a territory');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0a1', true);
set local role authenticated;
select lives_ok($$insert into public.territories (user_id, name, center_latitude, center_longitude) values ('00000000-0000-0000-0000-00000000c0a1', 'North', 30.2, -97.7)$$, 'owner can create a territory');
reset role;

select * from finish();
rollback;
