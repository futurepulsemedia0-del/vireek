-- Customer data-rights ledger (task 33): staff view over existing consent records + opt-out effect on FUTURE aggregates (pgTAP).
-- Run with:  supabase test db        (NOT run in the environment that produced this file: no Postgres was available.)
-- Companion to state_of_calls_report.test.sql (which already proves consent default-off, idempotence and k-masking).
-- Fixtures: s1 = staff, c1 / c2 = customer account owners that opt in, c3 = customer that never opts in.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 's1@dr.test'),
  ('00000000-0000-0000-0000-0000000000f1', 'c1@dr.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'c2@dr.test'),
  ('00000000-0000-0000-0000-0000000000f3', 'c3@dr.test')
on conflict (id) do nothing;
insert into profiles (id, email, role, is_staff) values
  ('00000000-0000-0000-0000-0000000000e1', 's1@dr.test', 'owner', true),
  ('00000000-0000-0000-0000-0000000000f1', 'c1@dr.test', 'owner', false),
  ('00000000-0000-0000-0000-0000000000f2', 'c2@dr.test', 'owner', false),
  ('00000000-0000-0000-0000-0000000000f3', 'c3@dr.test', 'owner', false)
on conflict (id) do update set is_staff = excluded.is_staff, role = excluded.role;

-- January 2026 calls for the two contributing accounts and the non-contributing one
insert into public.calls (user_id, call_datetime, status)
select u, '2026-01-10 12:00+00', case when i <= m then 'missed' else 'new_lead' end
  from (values ('00000000-0000-0000-0000-0000000000f1'::uuid, 100, 10), ('00000000-0000-0000-0000-0000000000f2', 200, 40),
               ('00000000-0000-0000-0000-0000000000f3', 300, 30)) t(u, n, m),
       generate_series(1, n) i;

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end; $$;

-- ---- 1. access ----------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.staff_account_data_rights(uuid, text)', 'execute'), 'anon cannot execute the account view');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select throws_ok($$select public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1')$$, '42501', 'forbidden', 'a customer cannot read another account''s data-rights view');
select throws_ok($$select public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f3')$$, '42501', 'forbidden', 'a customer cannot read even their own through the staff view');
select throws_ok($$select public.staff_data_rights_summary()$$, '42501', 'forbidden', 'a customer cannot read the summary');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select throws_ok($$select public.staff_account_data_rights()$$, '22023', 'account_required', 'an account id or an email is required');
select throws_ok($$select public.staff_account_data_rights('00000000-0000-0000-0000-00000000ffff')$$, 'P0002', 'not_found', 'unknown account');
reset role;

-- ---- 2. default: nothing permitted -----------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'status'), 'not_set', 'aggregate programme defaults to not set');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'used_in_next_build')::boolean, false, 'a non-contributing account is not used in the next build');
select is((select count(*)::int from jsonb_array_elements(public.staff_account_data_rights(p_email => 'c1@dr.test') -> 'flows') f where (f ->> 'permitted')::boolean), 0, 'no cross-tenant flow is permitted by default (lookup by email works)');
reset role;

-- ---- 3. opt in: ledger + next build -------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1'); select public.set_report_contribution(true, 'v1');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2'); select public.set_report_contribution(true, 'v1');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'status'), 'granted', 'staff sees the opt-in');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'terms_version'), 'v1', 'terms version of the opt-in is shown');
select ok((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'granted_at') is not null, 'opt-in timestamp is shown');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'programmes' -> 0 ->> 'used_in_next_build')::boolean, true, 'an opted-in account is used in the next build');
reset role;
select is((select n_orgs from public.report_build_raw_cells('2026', '2026-01-01', '2027-01-01', 1) where metric_key = 'answer_rate' and dim = 'national'), 2, 'aggregate contains exactly the two opted-in accounts');

-- ---- 4. opt out: ledger keeps both rows; FUTURE aggregates exclude the account --------------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2'); select public.set_report_contribution(false);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f2') -> 'programmes' -> 0 ->> 'status'), 'revoked', 'staff sees the opt-out');
select ok((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f2') -> 'programmes' -> 0 ->> 'revoked_at') is not null, 'opt-out timestamp is shown');
select is(jsonb_array_length(public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f2') -> 'programmes' -> 0 -> 'events'), 2, 'ledger shows both the opt-in and the opt-out');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f2') -> 'programmes' -> 0 -> 'events' -> 0 ->> 'action'), 'revoked', 'most recent ledger entry first');
select is((public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f2') -> 'programmes' -> 0 ->> 'used_in_next_build')::boolean, false, 'the view says the opted-out account is not used in the next build');
reset role;
select is((select n_orgs from public.report_build_raw_cells('2026', '2026-01-01', '2027-01-01', 1) where metric_key = 'answer_rate' and dim = 'national'), 1, 'opt-out removes the account from the next aggregate build');
select is((select n_events from public.report_build_raw_cells('2026', '2026-01-01', '2027-01-01', 1) where metric_key = 'answer_rate' and dim = 'national'), 100, 'only the remaining contributor''s events are counted');

-- ---- 5. Service Data Exchange gate: opt-in then opt-out -----------------------------------
insert into public.sde_consents (user_id, domain, status, terms_version, granted_at)
values ('00000000-0000-0000-0000-0000000000f1', 'outcomes', 'granted', 'v1', now());
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((select (f ->> 'permitted')::boolean from jsonb_array_elements(public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'flows') f where f ->> 'flow_key' = 'benchmark_cohorts'), true, 'a granted SDE domain permits the flows mapped to it');
reset role;
update public.sde_consents set status = 'revoked', revoked_at = now() where user_id = '00000000-0000-0000-0000-0000000000f1' and domain = 'outcomes';
select is(public.xtl_contributes('00000000-0000-0000-0000-0000000000f1', 'benchmark_cohorts'), false, 'after opt-out the gate used by the builders excludes the account');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((select (f ->> 'permitted')::boolean from jsonb_array_elements(public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'flows') f where f ->> 'flow_key' = 'benchmark_cohorts'), false, 'the staff view agrees with the gate after opt-out');
reset role;

-- ---- 5b. terms version accepted per account -------------------------------------------------
-- own fixture document, so the test does not depend on which baseline rows a deployment seeded
insert into public.legal_document_versions (doc_key, version, title, effective_at) values ('drtest', 1, 'Data rights test document', now() - interval '1 day');
insert into public.legal_acceptances (user_id, version_id, doc_key, version, source, account_owner_id)
select '00000000-0000-0000-0000-0000000000f1', v.id, v.doc_key, v.version, 'settings', '00000000-0000-0000-0000-0000000000f1'
  from public.legal_document_versions v where v.doc_key = 'drtest' and v.version = 1;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select is((select (d ->> 'accepted_version')::int from jsonb_array_elements(public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f1') -> 'terms' -> 'by_document') d where d ->> 'doc_key' = 'drtest'), 1, 'staff sees the terms version this account accepted');
select is(jsonb_array_length(public.staff_account_data_rights('00000000-0000-0000-0000-0000000000f3') -> 'terms' -> 'acceptances'), 0, 'an account with no acceptance rows shows none');
reset role;

-- ---- 6. audit ---------------------------------------------------------------------
select ok(exists (select 1 from audit_log where action = 'data_rights_viewed' and target_id = '00000000-0000-0000-0000-0000000000f1'), 'each staff read of an account is audit-logged on that account');

select * from finish();
rollback;
