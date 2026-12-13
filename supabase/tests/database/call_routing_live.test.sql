-- Call routing live engine: live_mode guards, optimistic-lock safety, decision audit RLS (pgTAP).
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

-- O owner, M member with can_manage_numbers, N member without it, X owner of ANOTHER account.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@crl.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'manager@crl.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'plain@crl.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'other@crl.test');
insert into public.profiles (id, email, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@crl.test', 'owner'),
  ('00000000-0000-0000-0000-0000000000b1', 'other@crl.test', 'owner');
insert into public.team_members (id, account_owner_id, member_email, member_name, role, user_id, invite_status, permissions) values
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', 'manager@crl.test', 'Mia', 'technician',
   '00000000-0000-0000-0000-0000000000a2', 'active', '{"can_manage_numbers": true}'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', 'plain@crl.test', 'Pat', 'technician',
   '00000000-0000-0000-0000-0000000000a3', 'active', '{}');

-- Fixtures written as the table owner (the service role does the same in production).
insert into public.call_routing_configs (account_owner_id, draft)
  values ('00000000-0000-0000-0000-0000000000a1', '{"schemaVersion":1}'::jsonb);

select is((select live_mode from public.call_routing_configs where account_owner_id = '00000000-0000-0000-0000-0000000000a1'),
  'off', 'live_mode defaults to off for existing and new rows');

select throws_ok($$update public.call_routing_configs set live_mode = 'enforce' where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23514', null, 'enforce is refused while nothing is published');
select throws_ok($$update public.call_routing_configs set live_mode = 'shadow' where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23514', null, 'shadow is refused while nothing is published');

update public.call_routing_configs set published = '{"schemaVersion":1}'::jsonb, published_version = 1
  where account_owner_id = '00000000-0000-0000-0000-0000000000a1';
select throws_ok($$update public.call_routing_configs set live_mode = 'bogus' where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  '23514', null, 'unknown modes are refused');
select lives_ok($$update public.call_routing_configs set live_mode = 'shadow' where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$,
  'shadow is accepted once a flow is published');

-- updated_at is the editor's optimistic lock: a pure mode switch must not move it, a real edit must.
select set_config('t.u0', (select updated_at::text from public.call_routing_configs where account_owner_id = '00000000-0000-0000-0000-0000000000a1'), true);
update public.call_routing_configs set live_mode = 'enforce' where account_owner_id = '00000000-0000-0000-0000-0000000000a1';
select is((select updated_at::text from public.call_routing_configs where account_owner_id = '00000000-0000-0000-0000-0000000000a1'),
  current_setting('t.u0'), 'switching live_mode does not move updated_at');
update public.call_routing_configs set draft = '{"schemaVersion":1,"x":1}'::jsonb where account_owner_id = '00000000-0000-0000-0000-0000000000a1';
select isnt((select updated_at::text from public.call_routing_configs where account_owner_id = '00000000-0000-0000-0000-0000000000a1'),
  current_setting('t.u0'), 'editing the draft still moves updated_at');

-- Decision audit rows (service role / table owner writes).
insert into public.call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, chosen_kind, chosen_stage, applied_source, differs_from_legacy)
  values ('00000000-0000-0000-0000-0000000000a1', 'call-1', 'shadow', 1, 'dial', 'rule', 'legacy', true);
insert into public.call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, chosen_kind, chosen_stage, applied_source, differs_from_legacy)
  values ('00000000-0000-0000-0000-0000000000a1', 'call-1', 'enforce', 2, 'ai', 'fallback', 'config', false)
  on conflict (account_owner_id, vapi_call_id) do nothing;
select is((select count(*)::int from public.call_routing_decisions where vapi_call_id = 'call-1'), 1, 'one decision per call: a replay does not add a second row');
select throws_ok($$update public.call_routing_decisions set mode = 'enforce' where vapi_call_id = 'call-1'$$,
  'P0001', 'call_routing_decisions rows are immutable', 'decisions cannot be rewritten');
select throws_ok($$insert into public.call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, chosen_kind, chosen_stage, applied_source, differs_from_legacy, language_key)
  values ('00000000-0000-0000-0000-0000000000a1', 'call-2', 'shadow', 1, 'dial', 'rule', 'legacy', true, repeat('x', 41))$$,
  '23514', null, 'language_key is capped');
select throws_ok($$insert into public.call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, chosen_kind, chosen_stage, applied_source, differs_from_legacy)
  values ('00000000-0000-0000-0000-0000000000a1', 'call-3', 'off', 1, 'dial', 'rule', 'legacy', true)$$,
  '23514', null, 'mode off is never audited');

-- Hint columns on calls are capped.
insert into public.calls (id, user_id, call_datetime, vapi_call_id)
  values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', now(), 'call-1');
select lives_ok($$update public.calls set routing_language_hint = 'Spanish', routing_department_hint = 'Service' where id = '00000000-0000-0000-0000-0000000000d1'$$,
  'valid routing hints are stored');
select throws_ok($$update public.calls set routing_language_hint = repeat('x', 61) where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '23514', null, 'language hint is capped at 60');
select throws_ok($$update public.calls set routing_department_hint = repeat('x', 81) where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '23514', null, 'department hint is capped at 80');

-- RLS on the decision log.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select is((select count(*)::int from public.call_routing_decisions), 1, 'owner reads the account decisions');
select throws_ok($$insert into public.call_routing_decisions (account_owner_id, vapi_call_id, mode, config_version, chosen_kind, chosen_stage, applied_source, differs_from_legacy)
  values ('00000000-0000-0000-0000-0000000000a1', 'forged', 'shadow', 1, 'dial', 'rule', 'legacy', true)$$,
  '42501', null, 'a client cannot forge an audit row');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated"}', true);
select is((select count(*)::int from public.call_routing_decisions), 1, 'a member with can_manage_numbers reads the decisions');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated"}', true);
select is((select count(*)::int from public.call_routing_decisions), 0, 'a member without the permission sees nothing');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);
select is((select count(*)::int from public.call_routing_decisions), 0, 'another tenant sees nothing');

select * from finish();
rollback;
