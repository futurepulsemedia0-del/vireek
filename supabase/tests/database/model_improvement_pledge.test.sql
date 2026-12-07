-- Training-data pledge (pgTAP): default OFF, fail-closed gate, owner-only RPC, append-only log, central gate effect.
-- Migration under test: 20290312000100_model_improvement_pledge.sql      Run with:  supabase test db
-- NOT EXECUTED when this file was written (no database was available); run it before release.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000d0a1', 'a@mip.test'),
  ('00000000-0000-0000-0000-00000000d0b1', 'b@mip.test');

-- ------------------------------------------------------------------ defaults --
select is(public.model_improvement_allowed('00000000-0000-0000-0000-00000000d0a1'), false, 'no row => not allowed (default OFF)');
select is(public.model_improvement_allowed(null), false, 'NULL account => not allowed');
select col_default_is('public', 'model_improvement_settings', 'allow_model_improvement', 'false', 'column default is false');

-- ------------------------------------------------------------ privileges/RLS --
select ok((select relrowsecurity from pg_class where oid = 'public.model_improvement_settings'::regclass), 'settings RLS on');
select ok((select relrowsecurity from pg_class where oid = 'public.model_improvement_events'::regclass), 'events RLS on');
select ok(not has_function_privilege('authenticated', 'public.model_improvement_allowed(uuid)', 'execute'), 'clients cannot call the predicate');
select ok(not has_function_privilege('anon', 'public.model_improvement_allowed(uuid)', 'execute'), 'anon cannot call the predicate');
select ok(not has_table_privilege('authenticated', 'public.model_improvement_settings', 'insert'), 'clients cannot insert settings');
select ok(not has_table_privilege('authenticated', 'public.model_improvement_settings', 'update'), 'clients cannot update settings');

-- -------------------------------------------------- owner-only RPC + audit log --
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000d0a1","role":"authenticated"}', true);
set local role authenticated;
select is((public.set_allow_model_improvement(true, 'test-1') ->> 'allow_model_improvement')::boolean, true, 'owner can turn it on');
select is((public.get_model_improvement_setting() ->> 'allow_model_improvement')::boolean, true, 'owner reads it back');
select is((public.set_allow_model_improvement(true, 'test-1') ->> 'allow_model_improvement')::boolean, true, 'idempotent');
reset role;
select is(public.model_improvement_allowed('00000000-0000-0000-0000-00000000d0a1'), true, 'predicate sees the opt-in');
select is((select count(*)::int from public.model_improvement_events where user_id = '00000000-0000-0000-0000-00000000d0a1'), 1, 'one event for one real change (no event for a no-op)');
select throws_ok($$update public.model_improvement_events set new_value = false$$, 'model_improvement_events is append-only', 'log cannot be edited');
select throws_ok($$delete from public.model_improvement_events$$, 'model_improvement_events is append-only', 'log cannot be deleted');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000d0a1","role":"authenticated"}', true);
set local role authenticated;
select is((public.set_allow_model_improvement(false, 'test-1') ->> 'allow_model_improvement')::boolean, false, 'owner can turn it off');
reset role;
select is(public.model_improvement_allowed('00000000-0000-0000-0000-00000000d0a1'), false, 'turning off takes effect at once');
select is((select count(*)::int from public.model_improvement_events where user_id = '00000000-0000-0000-0000-00000000d0a1'), 2, 'two events after on and off');

-- anonymous callers cannot change anything
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select throws_ok($$select public.set_allow_model_improvement(true)$$, null, null, 'anon cannot call the setter');
reset role;

-- ------------------------------------------------------ central gate effect --
-- b grants the SDE domain but never switches the pledge on: excluded. After opting in: included. After opting out: excluded again.
insert into public.sde_consents (user_id, domain, status, terms_version, granted_at)
values ('00000000-0000-0000-0000-00000000d0b1', 'outcomes', 'granted', 'test', now());
select is((select count(*)::int from public.xtl_contributors('benchmark_cohorts') u where u = '00000000-0000-0000-0000-00000000d0b1'), 0,
  'SDE consent alone is not enough: switch is OFF');
insert into public.model_improvement_settings (user_id, allow_model_improvement) values ('00000000-0000-0000-0000-00000000d0b1', true);
select is((select count(*)::int from public.xtl_contributors('benchmark_cohorts') u where u = '00000000-0000-0000-0000-00000000d0b1'), 1,
  'both consents => contributor');
update public.model_improvement_settings set allow_model_improvement = false where user_id = '00000000-0000-0000-0000-00000000d0b1';
select is((select count(*)::int from public.xtl_contributors('benchmark_cohorts') u where u = '00000000-0000-0000-0000-00000000d0b1'), 0,
  'revoking the switch removes the account at the next evaluation (no cache)');
update public.cross_tenant_flows set requires_model_improvement = false where flow_key = 'benchmark_cohorts';
select is((select count(*)::int from public.xtl_contributors('benchmark_cohorts') u where u = '00000000-0000-0000-0000-00000000d0b1'), 1,
  'a flow explicitly exempted by counsel/product falls back to the SDE consent only');

-- ------------------------------------------------ structural proof of coverage --
create or replace function pg_temp.def_has(p_fn text, p_needle text) returns boolean language sql as $$
  select coalesce(bool_or(position(p_needle in pg_get_functiondef(p.oid)) > 0), false)
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = p_fn
$$;
select ok(pg_temp.def_has('sde_refresh_exchange', 'model_improvement_allowed'), 'SDE refresh carries the pledge predicate');
select ok(pg_temp.def_has('build_outcome_aggregates', 'model_improvement_allowed'), 'outcome aggregates carry the pledge predicate');
select ok(pg_temp.def_has('get_voice_pooled_prior', 'model_improvement_allowed'), 'voice pooled priors carry the pledge predicate');
select ok(position('model_improvement_allowed' in pg_get_viewdef('public.outcome_dataset_v1'::regclass)) > 0, 'outcome dataset view carries the pledge predicate');

select * from finish();
rollback;
