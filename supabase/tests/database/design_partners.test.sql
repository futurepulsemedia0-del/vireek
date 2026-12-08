-- Design-partner programme: staff-only RLS, constraints, flag-grant hook (override-based), auto-revoke, audit (pgTAP).
-- Needs 20290312000101_design_partners.sql applied.  Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(63);

-- ---------------------------------------------------------------- fixtures --
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'staff@dp.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'owner-a@dp.test'),   -- tenant A (the design partner)
  ('00000000-0000-0000-0000-0000000000d3', 'owner-b@dp.test');   -- tenant B (unrelated customer)
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000000d1';

insert into public.feature_flags (key, name, enabled, rollout_pct, risk) values
  ('dp_low',    'DP low risk',      true,  0, 'low'),
  ('dp_manual', 'DP manual',        true,  0, 'low'),
  ('dp_off',    'DP master off',    false, 0, 'low'),
  ('dp_hi',     'DP high risk',     true,  0, 'high');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create or replace function pg_temp.act_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.flag_id(p_key text) returns uuid language sql as $$ select id from public.feature_flags where key = p_key $$;
create or replace function pg_temp.tenant_sees(p_tenant uuid, p_key text) returns boolean language plpgsql as $$
declare r boolean;
begin
  perform pg_temp.act_as(p_tenant);
  select exists (select 1 from public.get_my_feature_flags() f where f.flag_key = p_key) into r;
  perform pg_temp.act_admin();
  return r;
end $$;

-- ------------------------------------------------------ constraints (as staff) --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');

select lives_ok($$insert into public.design_partners (id, display_name) values ('10000000-0000-0000-0000-000000000001', 'Prospect Co')$$,
  'staff can register a prospect without a tenant');
select throws_ok($$insert into public.design_partners (display_name, status) values ('X', 'active')$$, '23514', null,
  'active needs a tenant (and a signed agreement)');
select throws_ok($$insert into public.design_partners (display_name, tenant_id, status) values ('X', '00000000-0000-0000-0000-0000000000d2', 'active')$$, '23514', null,
  'active needs a signed agreement');
select throws_ok($$insert into public.design_partners (display_name, focus_areas) values ('X', '{"Bad Slug"}')$$, '23514', null,
  'focus_areas must be lower-case slugs');
select throws_ok($$insert into public.design_partners (display_name, feedback_cadence) values ('X', 'hourly')$$, '23514', null,
  'feedback_cadence must be a known value');
select throws_ok($$insert into public.design_partners (display_name, tenant_id) values ('X', gen_random_uuid())$$, 'P0002', null,
  'an unknown tenant is rejected');

select lives_ok($$insert into public.design_partners (id, display_name, tenant_id, status, agreement_status, focus_areas, feedback_cadence, next_feedback_due_on)
  values ('10000000-0000-0000-0000-000000000002', 'Partner A', '00000000-0000-0000-0000-0000000000d2', 'invited', 'signed', '{dispatch,invoicing}', 'monthly', current_date - 3)$$,
  'staff can register a partner linked to tenant A');
select throws_ok($$insert into public.design_partners (display_name, tenant_id) values ('Dup', '00000000-0000-0000-0000-0000000000d2')$$, '23505', null,
  'one open partnership per tenant');
select throws_ok($$update public.design_partners set tenant_id = '00000000-0000-0000-0000-0000000000d3' where id = '10000000-0000-0000-0000-000000000002'$$, '22023', null,
  'a linked tenant cannot be re-pointed');

-- grants need an ACTIVE partner
select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$, '55000', null,
  'cannot grant to a partner that is not active');
select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000001', pg_temp.flag_id('dp_low'))$$, '55000', null,
  'cannot grant to a prospect without a tenant');

update public.design_partners set status = 'active' where id = '10000000-0000-0000-0000-000000000002';
select ok((select started_on is not null and ended_on is null from public.design_partners where id = '10000000-0000-0000-0000-000000000002'),
  'activation stamps started_on and leaves ended_on empty');

-- ------------------------------------------------------------ grant hook --
select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$,
  'staff can grant a low-risk flag to an active partner');
select pg_temp.act_admin();
select ok(exists (select 1 from public.feature_flag_overrides o where o.flag_id = pg_temp.flag_id('dp_low')
    and o.tenant_id = '00000000-0000-0000-0000-0000000000d2' and o.state = 'on'
    and o.note = 'design-partner:10000000-0000-0000-0000-000000000002'),
  'grant writes an ON override tagged with the partner marker');
select ok(pg_temp.tenant_sees('00000000-0000-0000-0000-0000000000d2', 'dp_low'), 'tenant A now receives the flag through get_my_feature_flags()');
select ok(NOT pg_temp.tenant_sees('00000000-0000-0000-0000-0000000000d3', 'dp_low'), 'tenant B does not (no cross-tenant exposure)');
select ok(exists (select 1 from public.feature_flag_audit a where a.flag_key = 'dp_low' and a.action = 'override_set'
    and a.tenant_id = '00000000-0000-0000-0000-0000000000d2'), 'the existing flag audit records the grant');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$,
  'granting twice is an idempotent no-op');
select is((select count(*)::int from public.design_partner_flag_grants where partner_id = '10000000-0000-0000-0000-000000000002'), 1,
  'still exactly one grant row');
select is((select count(*)::int from public.design_partner_audit where partner_id = '10000000-0000-0000-0000-000000000002' and action = 'flag_grant'), 1,
  'the repeat did not write a second grant audit row');

select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_hi'))$$, '42501', null,
  'high-risk flags are refused (two-person flow only)');
select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', gen_random_uuid())$$, 'P0002', null,
  'unknown flag');
select throws_ok($$select public.staff_grant_design_partner_flag(gen_random_uuid(), pg_temp.flag_id('dp_low'))$$, 'P0002', null,
  'unknown partner');

-- master switch still wins
select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_off'))$$,
  'a flag whose master switch is off can still be granted');
select ok(NOT pg_temp.tenant_sees('00000000-0000-0000-0000-0000000000d2', 'dp_off'), 'but the master switch keeps it off for the partner');

-- manual overrides are never overwritten
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select lives_ok($$select public.staff_set_flag_override(pg_temp.flag_id('dp_manual'), '00000000-0000-0000-0000-0000000000d2', 'off', 'manual decision')$$,
  'staff sets a manual override');
select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_manual'))$$, '55000', null,
  'grant refuses to overwrite a manual override');

-- ---------------------------------------------------------------- revoke --
select is(public.staff_revoke_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low')), true,
  'revoke removes the programme override');
select pg_temp.act_admin();
select ok(NOT exists (select 1 from public.feature_flag_overrides where flag_id = pg_temp.flag_id('dp_low') and tenant_id = '00000000-0000-0000-0000-0000000000d2'),
  'the override row is gone');
select ok(NOT pg_temp.tenant_sees('00000000-0000-0000-0000-0000000000d2', 'dp_low'), 'tenant A loses the flag');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select is(public.staff_revoke_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low')), false,
  'revoking again is a harmless no-op');

-- a person who takes over the override keeps it
select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$, 're-grant');
select lives_ok($$select public.staff_set_flag_override(pg_temp.flag_id('dp_low'), '00000000-0000-0000-0000-0000000000d2', 'on', 'taken over by hand')$$,
  'staff overwrites the note by hand');
select is(public.staff_revoke_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low')), false,
  'revoke leaves a hand-edited override alone');
select pg_temp.act_admin();
select ok(exists (select 1 from public.feature_flag_overrides where flag_id = pg_temp.flag_id('dp_low') and tenant_id = '00000000-0000-0000-0000-0000000000d2'),
  'the hand-edited override is still there');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select lives_ok($$select public.staff_set_flag_override(pg_temp.flag_id('dp_low'), '00000000-0000-0000-0000-0000000000d2', 'inherit')$$, 'cleanup');

-- ------------------------------------------------- access ends with the partnership --
select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$, 'grant before pausing');
update public.design_partners set status = 'paused' where id = '10000000-0000-0000-0000-000000000002';
select pg_temp.act_admin();
select ok(NOT exists (select 1 from public.feature_flag_overrides where note = 'design-partner:10000000-0000-0000-0000-000000000002'),
  'pausing removes every programme override');
select is((select count(*)::int from public.design_partner_flag_grants where partner_id = '10000000-0000-0000-0000-000000000002'), 0,
  'and every grant row');
select ok(exists (select 1 from public.feature_flag_overrides where flag_id = pg_temp.flag_id('dp_manual') and note = 'manual decision'),
  'manual overrides are untouched by the automatic revoke');
select ok(NOT pg_temp.tenant_sees('00000000-0000-0000-0000-0000000000d2', 'dp_low'), 'tenant A no longer sees the flag');
select ok(exists (select 1 from public.design_partner_audit where partner_id = '10000000-0000-0000-0000-000000000002' and action = 'flag_revoke' and changes ->> 'reason' = 'status_paused'),
  'the automatic revoke is audited with its reason');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.design_partners set status = 'active' where id = '10000000-0000-0000-0000-000000000002';
select is((select count(*)::int from public.design_partner_flag_grants where partner_id = '10000000-0000-0000-0000-000000000002'), 0,
  'reactivating does not restore old grants');

select lives_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000002', pg_temp.flag_id('dp_low'))$$, 'grant before delete');
delete from public.design_partners where id = '10000000-0000-0000-0000-000000000002';
select pg_temp.act_admin();
select ok(NOT exists (select 1 from public.feature_flag_overrides where note = 'design-partner:10000000-0000-0000-0000-000000000002'),
  'deleting a partner removes its overrides');
select ok(exists (select 1 from public.design_partner_audit where partner_id = '10000000-0000-0000-0000-000000000002' and action = 'delete'),
  'the delete is audited (history outlives the row)');

-- ------------------------------------------------------------ audit and lists --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
update public.design_partners set notes = 'very private sentence' where id = '10000000-0000-0000-0000-000000000001';
select pg_temp.act_admin();
select ok((select changes -> 'notes' ->> 'changed' = 'true' and changes::text not like '%very private sentence%'
             from public.design_partner_audit where partner_id = '10000000-0000-0000-0000-000000000001' and action = 'update' order by id desc limit 1),
  'audit records that notes changed without copying the text');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select ok((select count(*) >= 1 from public.staff_list_design_partner_audit('10000000-0000-0000-0000-000000000001')), 'staff can read the audit through the RPC');
select ok((select count(*) = 1 from public.staff_list_design_partners() where id = '10000000-0000-0000-0000-000000000001'), 'staff list returns the partner');

-- -------------------------------------------------- non-staff and anon are locked out --
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select is((select count(*)::int from public.design_partners), 0, 'a customer sees no design-partner rows');
select is((select count(*)::int from public.design_partner_flag_grants), 0, 'a customer sees no grant rows');
select is((select count(*)::int from public.design_partner_audit), 0, 'a customer sees no audit rows');
select throws_ok($$insert into public.design_partners (display_name) values ('Self-enrol')$$, '42501', null, 'a customer cannot insert a partner row');
select lives_ok($$update public.design_partners set status = 'ended'$$, 'a customer update is a silent no-op under RLS');
select throws_ok($$select public.staff_list_design_partners()$$, '42501', null, 'a customer cannot call the staff list');
select throws_ok($$select public.staff_grant_design_partner_flag('10000000-0000-0000-0000-000000000001', pg_temp.flag_id('dp_low'))$$, '42501', null,
  'a customer cannot grant themselves a flag');
select throws_ok($$select public.staff_revoke_design_partner_flag('10000000-0000-0000-0000-000000000001', pg_temp.flag_id('dp_low'))$$, '42501', null, 'a customer cannot revoke');
select throws_ok($$select public.design_partner_revoke_all('10000000-0000-0000-0000-000000000001', 'x')$$, '42501', null, 'the internal revoke helper is not callable by clients');

select pg_temp.act_admin();
select is((select status from public.design_partners where id = '10000000-0000-0000-0000-000000000001'), 'prospect', 'the customer update changed nothing');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$insert into public.design_partner_flag_grants (partner_id, flag_id) values ('10000000-0000-0000-0000-000000000001', pg_temp.flag_id('dp_low'))$$, '42501', null,
  'even staff cannot write grants directly (RPC only)');
select throws_ok($$insert into public.design_partner_audit (partner_id, action) values ('10000000-0000-0000-0000-000000000001', 'create')$$, '42501', null,
  'even staff cannot write the audit table directly');

select pg_temp.act_anon();
select throws_ok($$select * from public.design_partners$$, '42501', null, 'anon has no table access');
select throws_ok($$select public.staff_list_design_partners()$$, '42501', null, 'anon cannot call the staff list');

select pg_temp.act_admin();
select * from finish();
rollback;
