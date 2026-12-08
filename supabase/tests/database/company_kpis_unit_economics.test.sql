-- Company KPI + per-account unit economics RPCs (20290402000000, 20290402000100): staff-only access, month windows,
-- revenue basis, cost buckets with estimated parts, unattributed cost, threshold setting (pgTAP).
-- NOT executed by the author (no Postgres in the authoring sandbox). Run with:  supabase test db
--
-- Fixture (month 2026-10, amounts in micro-USD = 1e-6 USD):
--   A  starter, Stripe customer cus_ue_a (ledger: active 9900c from 2026-10-02, canceled 2026-11-05 = AFTER the month)
--        cost: voice 1,200,000 + stt 100,000 + tts 150,000 + telephony 50,000 (provider_reported); llm 300,000 - 10,000 correction,
--        sms 40,000, other 10,000 (estimated)  => total 1,840,000, estimated 340,000
--        plus two rows OUTSIDE the month (2026-09-30 23:59:59 and 2026-11-01 00:00:00) that must be ignored
--   B  professional with a Stripe subscription id but NO ledger events (=> list price 24,900c, basis list_price_estimate)
--        cost: voice 3,000,000 provider_reported
--   C  starter, no subscription (=> unbilled, revenue 0)             cost: llm 500,000 estimated
--   D  enterprise via tier override, no subscription (=> unpriced, revenue NULL)   no cost
--   S  staff   N  ordinary non-staff user
--   cost row with account_id NULL: llm 70,000 estimated (unattributed)
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000f2a1', 'a@ue.test'),
  ('00000000-0000-0000-0000-00000000f2b1', 'b@ue.test'),
  ('00000000-0000-0000-0000-00000000f2c1', 'c@ue.test'),
  ('00000000-0000-0000-0000-00000000f2d1', 'd@ue.test'),
  ('00000000-0000-0000-0000-00000000f2e1', 'staff@ue.test'),
  ('00000000-0000-0000-0000-00000000f2f1', 'n@ue.test');
insert into public.profiles (id) values
  ('00000000-0000-0000-0000-00000000f2a1'), ('00000000-0000-0000-0000-00000000f2b1'), ('00000000-0000-0000-0000-00000000f2c1'),
  ('00000000-0000-0000-0000-00000000f2d1'), ('00000000-0000-0000-0000-00000000f2e1'), ('00000000-0000-0000-0000-00000000f2f1')
on conflict (id) do nothing;
update public.profiles set role = 'owner', plan = 'starter', stripe_customer_id = 'cus_ue_a', stripe_subscription_id = 'sub_ue_a' where id = '00000000-0000-0000-0000-00000000f2a1';
update public.profiles set role = 'owner', plan = 'professional', stripe_customer_id = 'cus_ue_b', stripe_subscription_id = 'sub_ue_b' where id = '00000000-0000-0000-0000-00000000f2b1';
update public.profiles set role = 'owner', plan = 'starter', stripe_subscription_id = null where id = '00000000-0000-0000-0000-00000000f2c1';
update public.profiles set role = 'owner', plan = 'starter', stripe_subscription_id = null, plan_tier_override = 'enterprise' where id = '00000000-0000-0000-0000-00000000f2d1';
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-00000000f2e1';
update public.profiles set role = 'owner', plan = 'starter', stripe_subscription_id = null where id = '00000000-0000-0000-0000-00000000f2f1';

insert into public.subscription_mrr_events (stripe_event_id, account_key, event_at, ord, kind, status, price_id, mrr_cents) values
  ('evt_ue_1', 'cus_ue_a', '2026-10-02 00:00:00+00', 0, 'subscription_created', 'active', 'price_x', 9900),
  ('evt_ue_2', 'cus_ue_a', '2026-11-05 00:00:00+00', 2, 'subscription_deleted', 'canceled', 'price_x', 0);

insert into public.cost_ledger (account_id, provider, resource_type, component, cost_micro, basis, kind, source, ref, occurred_at, reason) values
  ('00000000-0000-0000-0000-00000000f2a1', 'vapi',   'voice_minutes', 'voice_platform', 1200000, 'provider_reported', 'usage', 'ue-test', 'a-voice', '2026-10-05 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'vapi',   'stt',           'asr',             100000, 'provider_reported', 'usage', 'ue-test', 'a-stt',   '2026-10-05 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'vapi',   'tts',           'tts',             150000, 'provider_reported', 'usage', 'ue-test', 'a-tts',   '2026-10-05 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'twilio', 'telephony',     'carrier_in',       50000, 'provider_reported', 'usage', 'ue-test', 'a-tel',   '2026-10-05 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'openai', 'llm_tokens',    'llm',             300000, 'estimated',         'usage', 'ue-test', 'a-llm',   '2026-10-06 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'openai', 'llm_tokens',    'llm',             -10000, 'estimated',         'correction', 'ue-test', 'a-llm-corr', '2026-10-07 10:00:00+00', 'offsetting correction for fixture'),
  ('00000000-0000-0000-0000-00000000f2a1', 'twilio', 'sms_segments',  'sms_segment',      40000, 'estimated',         'usage', 'ue-test', 'a-sms',   '2026-10-08 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'google', 'maps',          'geocode',          10000, 'estimated',         'usage', 'ue-test', 'a-maps',  '2026-10-09 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'vapi',   'voice_minutes', 'voice_platform',  9999999, 'provider_reported', 'usage', 'ue-test', 'a-before', '2026-09-30 23:59:59+00', null),
  ('00000000-0000-0000-0000-00000000f2a1', 'vapi',   'voice_minutes', 'voice_platform',  9999999, 'provider_reported', 'usage', 'ue-test', 'a-after',  '2026-11-01 00:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2b1', 'vapi',   'voice_minutes', 'voice_platform',  3000000, 'provider_reported', 'usage', 'ue-test', 'b-voice', '2026-10-07 10:00:00+00', null),
  ('00000000-0000-0000-0000-00000000f2c1', 'openai', 'llm_tokens',    'llm',              500000, 'estimated',         'usage', 'ue-test', 'c-llm',   '2026-10-13 08:00:00+00', null),
  (null,                                   'openai', 'llm_tokens',    'llm',               70000, 'estimated',         'usage', 'ue-test', 'x-llm',   '2026-10-14 08:00:00+00', null);

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.acc(r jsonb, p_id text) returns jsonb language sql as $$
  select a from jsonb_array_elements(r -> 'accounts') a where a ->> 'account_id' = p_id
$$;

-- Structure and grants ---------------------------------------------------------------------------------------------
select has_function('public', 'staff_company_kpi_events', array[]::text[], 'staff_company_kpi_events exists');
select has_function('public', 'staff_company_kpi_costs', array['date'], 'staff_company_kpi_costs exists');
select has_function('public', 'staff_account_unit_economics', array['date'], 'staff_account_unit_economics exists');
select has_function('public', 'staff_set_min_gross_margin_pct', array['numeric'], 'staff_set_min_gross_margin_pct exists');
select is(has_function_privilege('anon', 'public.staff_company_kpi_events()', 'EXECUTE'), false, 'anon cannot run the KPI events RPC');
select is(has_function_privilege('anon', 'public.staff_account_unit_economics(date)', 'EXECUTE'), false, 'anon cannot run the per-account RPC');
select is((select count(*)::int from public.unit_economics_settings), 1, 'the settings table holds exactly one row');
select is((select min_gross_margin_pct from public.unit_economics_settings), null, 'no threshold is invented by default');

-- Non-staff are refused everywhere -----------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000f2f1');
select throws_ok($$select public.staff_company_kpi_events()$$, '42501', 'staff only', 'non-staff cannot read the subscription events');
select throws_ok($$select public.staff_company_kpi_costs('2026-10-01')$$, '42501', 'staff only', 'non-staff cannot read company cost aggregates');
select throws_ok($$select public.staff_account_unit_economics('2026-10-01')$$, '42501', 'staff only', 'non-staff cannot read per-account economics');
select throws_ok($$select public.staff_set_min_gross_margin_pct(50)$$, '42501', 'staff only', 'non-staff cannot change the threshold');
select is((select count(*)::int from public.unit_economics_settings), 0, 'RLS hides the settings row from non-staff');

-- Staff: company KPI ingredients -------------------------------------------------------------------------------------
select pg_temp.act_as('00000000-0000-0000-0000-00000000f2e1');
select is((public.staff_company_kpi_events() ->> 'total')::int, 2, 'events: total');
select is((public.staff_company_kpi_events() ->> 'truncated')::boolean, false, 'events: not truncated');
select is(jsonb_array_length(public.staff_company_kpi_events() -> 'events'), 2, 'events: both rows returned');
select is(public.staff_company_kpi_events() -> 'events' -> 0 ->> 0, 'cus_ue_a', 'events: first column is the account key');
select is((public.staff_company_kpi_events() -> 'events' -> 0 ->> 2)::int, 9900, 'events: third column is mrr_cents');

select is((public.staff_company_kpi_costs('2026-10-15') ->> 'total_micro')::bigint, 5410000::bigint, 'costs: total excludes rows outside the month and includes the correction');
select is((public.staff_company_kpi_costs('2026-10-01') ->> 'estimated_micro')::bigint, 910000::bigint, 'costs: estimated part');
select is((public.staff_company_kpi_costs('2026-10-01') ->> 'ai_micro')::bigint, 860000::bigint, 'costs: AI (llm_tokens) cost, net of the correction');
select is((public.staff_company_kpi_costs('2026-10-01') ->> 'ai_accounts')::int, 2, 'costs: attributed accounts with AI cost');
select is((public.staff_company_kpi_costs('2026-10-01') ->> 'unattributed_micro')::bigint, 70000::bigint, 'costs: unattributed cost');
select is((public.staff_company_kpi_costs('2026-12-01') ->> 'events')::int, 0, 'costs: a month without ledger rows reports 0 events (the client shows "no data")');

-- Staff: per-account economics ---------------------------------------------------------------------------------------
create temp table ue as select public.staff_account_unit_economics('2026-10-01') as r;
select is(pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2a1') ->> 'revenue_basis', 'stripe_mrr', 'A: revenue comes from the Stripe ledger');
select is((pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2a1') ->> 'revenue_cents')::bigint, 9900::bigint, 'A: MRR in effect at month end (the November cancellation is ignored)');
select is((pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2a1') ->> 'total_micro')::bigint, 1840000::bigint, 'A: month cost only');
select is((pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2a1') ->> 'llm_est_micro')::bigint, 290000::bigint, 'A: LLM cost is estimated and net of the correction');
select is(pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2b1') ->> 'revenue_basis', 'list_price_estimate', 'B: no ledger events -> list-price estimate');
select is(pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2c1') ->> 'revenue_basis', 'unbilled', 'C: unbilled account has revenue 0');
select is(pg_temp.acc((select r from ue), '00000000-0000-0000-0000-00000000f2d1'), null, 'D: no revenue and no cost -> not listed');

-- Threshold setting ----------------------------------------------------------------------------------------------------
select is(public.staff_set_min_gross_margin_pct(62.5), 62.50::numeric, 'staff can set the threshold');
select throws_ok($$select public.staff_set_min_gross_margin_pct(100.5)$$, '22023', 'threshold must be between 0 and 100', 'out-of-range threshold is rejected');

select * from finish();
rollback;
