-- Call routing after-hours: server-side publish validation, live_mode guard, audit, tenant isolation (pgTAP).
-- Run with:  supabase test db
-- ASSUMPTION (same as playbook_library.test.sql): inserting into auth.users creates the matching public.profiles row.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@other.test');
update public.profiles set role = 'owner' where id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

create or replace function pg_temp.cfg(p_extra_rule jsonb default null, p_tz text default 'Europe/Berlin') returns jsonb language sql as $$
  select jsonb_build_object(
    'schemaVersion', 1, 'timezone', p_tz, 'departments', '[]'::jsonb,
    'rules', coalesce(jsonb_build_array(p_extra_rule) , '[]'::jsonb),
    'fallback', jsonb_build_object('kind', 'ai', 'ringSeconds', 20));
$$;

create or replace function pg_temp.hours_rule(p_window jsonb, p_kind text default 'hours') returns jsonb language sql as $$
  select jsonb_build_object('id', 'r1', 'kind', p_kind, 'name', 'After hours', 'enabled', true, 'hoursState', 'closed',
    'window', p_window, 'target', jsonb_build_object('kind', 'phone', 'phone', '+4915112345678', 'ringSeconds', 20), 'overflow', null);
$$;

-- pure validator
select is(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["mon","tue"],"from":"22:00","to":"06:00"}'::jsonb))), null, 'valid overnight window passes');
select is(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["mon"],"from":"08:00","to":"24:00"}'::jsonb))), null, 'to=24:00 is allowed');
select isnt(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["mon"],"from":"08:00","to":"08:00"}'::jsonb))), null, 'from = to is rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":[],"from":"08:00","to":"09:00"}'::jsonb))), null, 'empty days are rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["funday"],"from":"08:00","to":"09:00"}'::jsonb))), null, 'unknown day is rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["mon"],"from":"8:00","to":"9:00"}'::jsonb))), null, 'non HH:mm times are rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(pg_temp.hours_rule('{"days":["mon"],"from":"08:00","to":"09:00"}'::jsonb, 'emergency'))), null, 'window on a non-hours rule is rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(null, 'Not/AZone')), null, 'unknown timezone is rejected');
select isnt(public.call_routing_validate_config(jsonb_set(pg_temp.cfg(), '{fallback}', '{"kind":"phone","phone":"123"}')), null, 'bad fallback phone is rejected');
select isnt(public.call_routing_validate_config(pg_temp.cfg(jsonb_set(pg_temp.hours_rule(null), '{target,ringSeconds}', '99'))), null, 'ringSeconds out of range is rejected');
select isnt(public.call_routing_validate_config(jsonb_set(pg_temp.cfg(), '{schemaVersion}', '2')), null, 'other schemaVersion is rejected');
select isnt(public.call_routing_validate_config(jsonb_set(pg_temp.cfg(), '{rules}', (select jsonb_agg(pg_temp.hours_rule(null)) from generate_series(1, 31)))), null, 'more than 30 rules is rejected');

-- owner A: draft, publish, audit
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$insert into public.call_routing_configs (account_owner_id, draft, updated_by)
  values ('00000000-0000-0000-0000-0000000000a1', pg_temp.cfg(), '00000000-0000-0000-0000-0000000000a1')$$, 'owner can save a draft (drafts are not validated)');
select lives_ok($$update public.call_routing_configs set published = pg_temp.cfg(pg_temp.hours_rule(null)), published_version = 1 where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$, 'owner can publish a valid config');
select throws_ok($$update public.call_routing_configs set published = pg_temp.cfg(null, 'Not/AZone'), published_version = 2 where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$, '22023', null, 'invalid published config is rejected by the server');
select throws_ok($$update public.call_routing_configs set published_version = 0 where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$, '22023', null, 'published_version cannot go down');
select lives_ok($$update public.call_routing_configs set live_mode = 'shadow' where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$, 'owner can enable shadow mode once published');
select lives_ok($$update public.call_routing_configs set draft = pg_temp.cfg(pg_temp.hours_rule(null)) where account_owner_id = '00000000-0000-0000-0000-0000000000a1'$$, 'draft edits do not need validation or audit');

reset role;
select is((select count(*)::int from public.audit_log where user_id = '00000000-0000-0000-0000-0000000000a1' and action = 'published_call_routing'), 1, 'publish wrote exactly one audit row');
select is((select count(*)::int from public.audit_log where user_id = '00000000-0000-0000-0000-0000000000a1' and action = 'changed_call_routing_live_mode'), 1, 'live_mode change wrote one audit row');
select is((select actor_id from public.audit_log where action = 'published_call_routing' limit 1), '00000000-0000-0000-0000-0000000000a1'::uuid, 'audit row carries the acting user');

-- owner B: live needs published, isolation
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select lives_ok($$insert into public.call_routing_configs (account_owner_id, draft, updated_by)
  values ('00000000-0000-0000-0000-0000000000b1', pg_temp.cfg(), '00000000-0000-0000-0000-0000000000b1')$$, 'tenant B can save a draft');
select throws_ok($$update public.call_routing_configs set live_mode = 'live' where account_owner_id = '00000000-0000-0000-0000-0000000000b1'$$, '23514', null, 'live mode needs a published config');
select throws_ok($$update public.call_routing_configs set live_mode = 'bogus' where account_owner_id = '00000000-0000-0000-0000-0000000000b1'$$, '23514', null, 'live_mode only accepts off/shadow/live');
select is((select count(*)::int from public.call_routing_configs), 1, 'tenant B sees only its own row');
create temp table b_upd as with u as (update public.call_routing_configs set live_mode = 'off' where account_owner_id = '00000000-0000-0000-0000-0000000000a1' returning 1) select count(*)::int as n from u;
select is((select n from b_upd), 0, 'tenant B cannot update tenant A');
select throws_ok($$insert into public.call_routing_configs (account_owner_id, draft) values ('00000000-0000-0000-0000-0000000000a1', '{}'::jsonb)$$, null, null, 'tenant B cannot insert for tenant A');

reset role;
select * from finish();
rollback;
