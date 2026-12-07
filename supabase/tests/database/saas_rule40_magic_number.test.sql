-- Rule of 40 / Magic Number inputs (20290314000001): raw inputs, "not recorded" rules, staff-only access, audited writes (pgTAP).
-- Run with:  supabase test db
-- Needs migrations 20281103000000 + 20281104000000 (growth analytics), 20290307000100 (metrics views) and 20290314000001.
--
-- Fixture (USD, MRR in cents, ledger starts 2024-01-10):
--   A  active 10 Jan 2024 10,000 (stays)           -> ARR 120,000 from Jan 2024
--   B  active 10 Jan 2025  5,000 (stays)           -> ARR 180,000 from Jan 2025
-- Spend (usd): Aug 2024 10,000 | Sep 2024 20,000 | Oct 2024 30,000 | Nov 2024 none | Dec 2024 none; EUR Sep 2024 999 (own currency).
-- Margin (manual): Jan 2025 -1,000 bp ebitda.
-- Expected for month 2025-01-01 / usd:
--   arr 180,000 | year-ago (Jan 2024) 120,000 | prior quarter end (Oct 2024) 120,000 | prior-quarter spend (Aug..Oct 2024) 60,000 over 3 months | margin -1,000 bp
-- Expected for month 2025-02-01 / usd: prior quarter = Sep..Nov 2024 -> 50,000 over 2 months (Nov has no row: NOT a zero month)
-- Expected for month 2024-12-01 / usd: year-ago (Dec 2023) has no ledger row -> NULL (history too short)
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-0000000d00' || lpad(n::text, 2, '0'))::uuid, 'r' || n || '@rule40.test' from generate_series(1, 3) n;
insert into public.profiles (id, is_staff)
select ('00000000-0000-0000-0000-0000000d00' || lpad(n::text, 2, '0'))::uuid, n = 3 from generate_series(1, 3) n
on conflict (id) do update set is_staff = excluded.is_staff;

create or replace function pg_temp.u(n int) returns uuid language sql as $$ select ('00000000-0000-0000-0000-0000000d00' || lpad(n::text, 2, '0'))::uuid $$;

insert into public.subscription_facts (stripe_event_id, stripe_subscription_id, user_id, occurred_at, event_type, status, mrr_cents, currency, discount_unresolved) values
  ('r1', 'ra', pg_temp.u(1), '2024-01-10 09:00+00', 'customer.subscription.created', 'active', 10000, 'usd', false),
  ('r2', 'rb', pg_temp.u(2), '2025-01-10 09:00+00', 'customer.subscription.created', 'active', 5000, 'usd', false);

insert into public.growth_marketing_spend (channel, month, amount_cents, currency) values
  ('google', '2024-08-01', 10000, 'usd'),
  ('google', '2024-09-01', 12000, 'usd'), ('sales', '2024-09-01', 8000, 'usd'), ('google', '2024-09-01', 999, 'eur'),
  ('google', '2024-10-01', 30000, 'usd');

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- ---------- structure and access ----------
select has_table('public', 'growth_profit_margin_inputs', 'margin input table exists');
select has_view('public', 'metrics_rule40_magic_inputs_v', 'inputs view exists');
select has_function('public', 'staff_metrics_rule40_magic', array['date', 'date'], 'staff report exists');
select is(has_table_privilege('anon', 'public.growth_profit_margin_inputs', 'SELECT'), false, 'anon cannot read margins');
select is(has_table_privilege('authenticated', 'public.growth_profit_margin_inputs', 'SELECT'), false, 'tenants cannot read margins');
select is(has_table_privilege('authenticated', 'public.growth_profit_margin_inputs', 'INSERT'), false, 'tenants cannot write margins directly');
select is(has_table_privilege('authenticated', 'public.metrics_rule40_magic_inputs_v', 'SELECT'), false, 'tenants cannot read the inputs view');
select is(has_function_privilege('anon', 'public.staff_metrics_rule40_magic(date, date)', 'EXECUTE'), false, 'anon cannot run the report');
select is(has_function_privilege('anon', 'public.staff_growth_profit_margin_upsert(date, integer, text, text)', 'EXECUTE'), false, 'anon cannot write a margin');

-- ---------- raw inputs (read as the table owner, before switching role) ----------
select is((select arr_cents from public.metrics_rule40_magic_inputs_v where month = '2025-01-01' and currency = 'usd'), 180000::bigint, 'ARR now = MRR x 12');
select is((select arr_year_ago_cents from public.metrics_rule40_magic_inputs_v where month = '2025-01-01' and currency = 'usd'), 120000::bigint, 'ARR 12 months earlier');
select is((select arr_prior_quarter_cents from public.metrics_rule40_magic_inputs_v where month = '2025-01-01' and currency = 'usd'), 120000::bigint, 'ARR 3 months earlier');
select is((select prior_quarter_spend_cents from public.metrics_rule40_magic_inputs_v where month = '2025-01-01' and currency = 'usd'), 60000::bigint, 'prior-quarter spend sums channels over Aug..Oct, usd only');
select is((select prior_quarter_spend_months from public.metrics_rule40_magic_inputs_v where month = '2025-01-01' and currency = 'usd'), 3, 'three months of spend present');
select is((select prior_quarter_spend_months from public.metrics_rule40_magic_inputs_v where month = '2025-02-01' and currency = 'usd'), 2, 'a month without a spend row is counted as missing, not zero');
select is((select arr_year_ago_cents from public.metrics_rule40_magic_inputs_v where month = '2024-12-01' and currency = 'usd'), null::bigint, 'no year-ago ledger row -> NULL, not 0');

-- ---------- staff access and writes ----------
select pg_temp.act_as(pg_temp.u(1));
select throws_ok($$ select public.staff_metrics_rule40_magic('2025-01-01', '2025-03-31') $$, '42501', null, 'a tenant cannot run the report');
select throws_ok($$ select public.staff_growth_profit_margin_upsert('2025-01-01', -1000, 'ebitda', null) $$, '42501', null, 'a tenant cannot write a margin');

select pg_temp.act_as(pg_temp.u(3));
select is(public.staff_growth_profit_margin_upsert('2025-01-17', -1000, 'EBITDA', '  first entry  '), '2025-01-01'::date, 'staff upsert normalises the month; basis is case-insensitive');
select is((public.staff_metrics_rule40_magic('2025-01-01', '2025-03-31') -> 'margins' -> 0 ->> 'margin_bp')::int, -1000, 'staff report returns the entered margin');
select throws_ok($$ select public.staff_growth_profit_margin_upsert('2025-01-01', 10001, 'ebitda', null) $$, '22023', null, 'margin above 100% is rejected');
select throws_ok($$ select public.staff_growth_profit_margin_upsert('2025-01-01', -1000, 'gross', null) $$, '22023', null, 'unknown basis is rejected (gross margin is not a profit margin)');
select throws_ok($$ select public.staff_growth_profit_margin_upsert('2999-01-01', 0, 'fcf', null) $$, '22023', null, 'future month is rejected');

select * from finish();
rollback;
