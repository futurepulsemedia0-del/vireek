-- Field experiments: gates, pre-registration freeze, append-only, tenant isolation (pgTAP).
-- Run with:  supabase test db        (NOT RUN in the authoring environment: no Postgres/Docker available there)
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- ---------------------------------------------------------------- fixtures --
-- a1 = owner of account A, b1 = owner of account B.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@fx-a.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner@fx-b.test');

insert into public.jobs (id, user_id, customer_name, scheduled_datetime, job_status) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'FX One', '2030-01-15 10:00+00', 'completed');

-- Only for the tests: pretend the owner reviewed two placeholders (the real registry ships as NEEDS_OWNER_REVIEW).
update public.procedure_registry set owner_review_status = 'reviewed'
 where id in ('placeholder_checklist_order_a', 'placeholder_checklist_order_b');

insert into public.experiments (id, user_id, name, hypothesis, arms, eligibility, mde_abs, baseline_rate, alpha, power, thresholds) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1', 'E1', 'order B reduces repeat visits',
   '[{"id":"control","is_control":true,"p":0.5,"procedure_id":"placeholder_checklist_order_a","procedure_version":1},
     {"id":"treat","is_control":false,"p":0.5,"procedure_id":"placeholder_checklist_order_b","procedure_version":1}]',
   '{"service_types":["hvac_repair"]}', 0.05, 0.2, 0.05, 0.8, '{}'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000a1', 'E2 never-randomize arm', 'should be refused',
   '[{"id":"control","is_control":true,"p":0.5,"procedure_id":"placeholder_checklist_order_a","procedure_version":1},
     {"id":"treat","is_control":false,"p":0.5,"procedure_id":"placeholder_gas_or_combustion_work","procedure_version":1}]',
   '{"service_types":["hvac_repair"]}', 0.05, 0.2, 0.05, 0.8,
   '{"futility_conditional_power":0.1,"min_clusters":10,"min_per_arm_at_look":100,"callback_rate_ceiling":0.5,"min_shadow_jobs_before_running":1}'),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000b1', 'E3 other tenant', 'tenant B',
   '[{"id":"control","is_control":true,"p":0.5,"procedure_id":"placeholder_checklist_order_a","procedure_version":1},
     {"id":"treat","is_control":false,"p":0.5,"procedure_id":"placeholder_checklist_order_b","procedure_version":1}]',
   '{"service_types":["hvac_repair"]}', 0.05, 0.2, 0.05, 0.8, '{}');

-- ----------------------------------------------------------- gates (guard) --
select throws_ok(
  $$update public.experiments set status = 'shadow' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '23514', null, 'cannot leave draft without the equipoise attestation');
select throws_ok(
  $$update public.experiments set status = 'running' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '42501', null, 'draft -> running is illegal: shadow mode always comes first');
select throws_ok(
  $$update public.experiments set status = 'shadow', equipoise_attested_by = user_id, equipoise_attested_at = now(), equipoise_text_version = 'eq-1'
     where id = '00000000-0000-0000-0000-0000000000f2'$$,
  '23514', null, 'a never_randomize procedure can never be an arm');
select throws_ok(
  $$update public.experiments set status = 'shadow', equipoise_attested_by = user_id, equipoise_attested_at = now(), equipoise_text_version = 'eq-1'
     where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '23514', null, 'owner-supplied pre-registration thresholds are mandatory (no defaults)');

select lives_ok(
  $$update public.experiments set status = 'shadow', equipoise_attested_by = user_id, equipoise_attested_at = now(), equipoise_text_version = 'eq-1',
      thresholds = '{"futility_conditional_power":0.1,"min_clusters":10,"min_per_arm_at_look":100,"callback_rate_ceiling":0.5,"min_shadow_jobs_before_running":1}'
     where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'a fully specified, attested experiment with reviewed registry procedures can enter shadow mode');
select is((select length(preregistration_hash) from public.experiments where id = '00000000-0000-0000-0000-0000000000f1'), 64,
  'the plan is hashed at start (sha-256 hex)');
select is((select count(*)::int from public.experiment_plan_versions where experiment_id = '00000000-0000-0000-0000-0000000000f1' and version = 1 and not post_hoc), 1,
  'plan version 1 (pre-registration) is recorded');
select throws_ok(
  $$update public.experiments set alpha = 0.2 where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '42501', null, 'the plan of a started experiment is frozen');
select throws_ok(
  $$update public.experiments set status = 'running' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  '23514', null, 'shadow -> running needs the pre-registered amount of shadow history');

-- service-role style rows (inserted here as the superuser)
insert into public.experiment_assignments (id, user_id, experiment_id, job_id, arm_id, propensity, stratum, seed, decision_source, policy_version) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1',
   '00000000-0000-0000-0000-0000000000e1', 'treat', 0.5, 'hvac_repair', 'seed', 'shadow', 'exp-1');
select lives_ok(
  $$update public.experiments set status = 'running' where id = '00000000-0000-0000-0000-0000000000f1'$$,
  'with shadow history the experiment may start running');

-- ------------------------------------------------------------- append-only --
select throws_ok($$update public.experiment_assignments set arm_id = 'control' where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '42501', null, 'assignments can never be updated');
select throws_ok($$delete from public.experiment_assignments where id = '00000000-0000-0000-0000-0000000000d1'$$,
  '42501', null, 'assignments can never be deleted directly');
select throws_ok(
  $$insert into public.experiment_assignments (user_id, experiment_id, job_id, decision_source, policy_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'excluded', 'exp-1')$$,
  '23514', null, 'an excluded decision must carry its exclusion reason');
select throws_ok(
  $$insert into public.experiment_outcomes (user_id, assignment_id, window_days, status, event, censored, estimator_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 30, 'censored', 'none_observed', true, 'est-1')$$,
  '23514', null, 'a censored outcome can never carry an event (never readable as a success)');
select lives_ok(
  $$insert into public.experiment_outcomes (user_id, assignment_id, window_days, status, event, censored, estimator_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 30, 'observed', 'none_observed', false, 'est-1')$$,
  'an observed outcome is accepted');

-- -------------------------------------------------- tenant isolation (RLS) --
create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.experiments), 2, 'owner A sees only A''s experiments');
select throws_ok(
  $$insert into public.experiment_assignments (user_id, experiment_id, job_id, arm_id, propensity, seed, decision_source, policy_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'treat', 0.5, 's', 'randomized', 'exp-1')$$,
  '42501', null, 'clients cannot forge randomized assignments (service role only)');
select lives_ok(
  $$insert into public.experiment_assignments (user_id, experiment_id, job_id, arm_id, decision_source, override_reason, overrides_assignment_id, actor_role, policy_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'control', 'override', 'customer_request',
            '00000000-0000-0000-0000-0000000000d1', 'technician', 'exp-1')$$,
  'a technician/dispatcher can always record an override with a reason code');
select throws_ok(
  $$insert into public.experiment_assignments (user_id, experiment_id, job_id, arm_id, decision_source, overrides_assignment_id, actor_role, policy_version)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', 'control', 'override',
            '00000000-0000-0000-0000-0000000000d1', 'technician', 'exp-1')$$,
  '23514', null, 'an override without a reason code is refused');
select ok((select count(*) from public.procedure_registry) >= 4, 'the registry is readable');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.experiments), 1, 'owner B sees only B''s experiment');
select is((select count(*)::int from public.experiment_assignments) + (select count(*)::int from public.experiment_outcomes)
        + (select count(*)::int from public.experiment_audit_log), 0, 'owner B sees none of A''s assignments, outcomes or audit rows');
select throws_ok($$select * from public.experiment_pseudonym_keys$$, '42501', null, 'the pseudonym salt is unreadable to clients');
select is((select count(*)::int from public.experiment_pooled_effects('placeholder_checklist_order_a', 1, 'placeholder_checklist_order_b', 1, 30)), 0,
  'pooled view returns nothing without consent / below the minimum group size');

select * from finish();
rollback;
