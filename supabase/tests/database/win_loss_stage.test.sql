-- Win/loss stage column and the 'stage' summary dimension (pgTAP). Complements win_loss_records.test.sql.
-- Run with:  supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'staff@vireek.test'),
  ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test');
insert into public.profiles (id, plan, created_at, is_staff) values
  ('00000000-0000-0000-0000-0000000000c1', 'starter', now() - interval '60 days', true),
  ('00000000-0000-0000-0000-0000000000a1', 'pro', now() - interval '60 days', false);

create or replace function pg_temp.act_as(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- ---------- structure ----------
select has_column('public', 'win_loss_records', 'stage', 'win_loss_records has a stage column');
select col_is_null('public', 'win_loss_records', 'stage', 'stage is optional (older rows have none)');
select ok((select coalesce(reloptions @> array['security_invoker=true'], false) from pg_class where oid = 'public.win_loss_summary'::regclass),
  'the summary view still runs with the caller''s rights after being recreated');
select ok(not has_table_privilege('anon', 'public.win_loss_summary', 'SELECT'), 'anon still has no SELECT on the summary view');
select ok(has_table_privilege('authenticated', 'public.win_loss_summary', 'SELECT'), 'authenticated can still SELECT the summary view (RLS decides the rows)');
select policies_are('public', 'win_loss_records',
  array['win_loss_records_staff_select', 'win_loss_records_staff_insert', 'win_loss_records_staff_update', 'win_loss_records_staff_delete'],
  'the four staff policies are unchanged');

-- ---------- staff: stage values ----------
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');

select lives_ok($$ insert into public.win_loss_records (deal_name, outcome, competitor, reasons, closed_on, deal_value_cents, stage)
  values ('Stage A', 'lost', 'ServiceTitan', array['price'], '2024-02-10', 1000000, 'proposal') $$, 'staff can record the stage of a lost deal');
select lives_ok($$ insert into public.win_loss_records (deal_name, outcome, competitor, reasons, closed_on, deal_value_cents, stage)
  values ('Stage B', 'lost', 'Jobber', array['price', 'features'], '2024-02-12', 500000, 'proposal') $$, 'a second loss at the same stage');
select lives_ok($$ insert into public.win_loss_records (deal_name, outcome, reasons, closed_on, deal_value_cents, stage)
  values ('Stage C', 'won', array['voice_quality'], '2024-05-20', 900000, 'contract_sent') $$, 'a win at the last stage');
select lives_ok($$ insert into public.win_loss_records (deal_name, outcome, competitor, reasons, closed_on, stage)
  values ('Stage D', 'lost', 'Jobber', array['support'], '2024-05-22', 'negotiation') $$, 'a loss at negotiation');
select lives_ok($$ insert into public.win_loss_records (deal_name, outcome, closed_on) values ('Stage E', 'no_decision', '2024-05-25') $$,
  'a deal without a stage is still allowed');

select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Bad1', 'no_decision', 'Proposal') $$,
  '23514', null, 'an upper-case stage key is rejected');
select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Bad2', 'no_decision', 'contract sent') $$,
  '23514', null, 'a stage key with a space is rejected');
select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Bad3', 'no_decision', '1proposal') $$,
  '23514', null, 'a stage key that starts with a digit is rejected');
select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Bad4', 'no_decision', '') $$,
  '23514', null, 'an empty stage key is rejected (use NULL for unknown)');
select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Bad5', 'no_decision', repeat('a', 41)) $$,
  '23514', null, 'a stage key over 40 characters is rejected');

select lives_ok($$ update public.win_loss_records set stage = 'negotiation' where deal_name = 'Stage B' $$, 'staff can correct the stage');
select is((select stage from public.win_loss_records where deal_name = 'Stage B'), 'negotiation', 'the corrected stage is stored');

-- ---------- the stage dimension ----------
select results_eq(
  $$ select wins, losses, no_decisions, decided, win_rate_pct, lost_value_cents from public.win_loss_summary where dimension = 'stage' and bucket = 'proposal' $$,
  $$ values (0, 1, 0, 1, 0.0::numeric, 1000000::bigint) $$,
  'proposal: one loss with its value');
select results_eq(
  $$ select wins, losses, decided, win_rate_pct from public.win_loss_summary where dimension = 'stage' and bucket = 'negotiation' $$,
  $$ values (0, 2, 2, 0.0::numeric) $$,
  'negotiation: the corrected deal plus Stage D');
select results_eq(
  $$ select wins, losses, win_rate_pct, won_value_cents from public.win_loss_summary where dimension = 'stage' and bucket = 'contract_sent' $$,
  $$ values (1, 0, 100.0::numeric, 900000::bigint) $$,
  'contract_sent: one win with its value');
select results_eq(
  $$ select no_decisions, decided, win_rate_pct from public.win_loss_summary where dimension = 'stage' and bucket = '(none)' $$,
  $$ values (1, 0, null::numeric) $$,
  'deals without a stage are grouped under (none) and have no win rate');
select is((select sum(wins + losses + no_decisions)::int from public.win_loss_summary where dimension = 'stage'),
  (select wins + losses + no_decisions from public.win_loss_summary where dimension = 'overall'),
  'each deal is counted exactly once across stage buckets');
select is((select count(*)::int from public.win_loss_summary where dimension = 'overall'), 1, 'the overall row is unchanged');
select is((select count(*)::int from public.win_loss_summary where dimension = 'reason' and bucket = 'price'), 1, 'reason rows are unchanged');

-- ---------- non-staff authenticated user ----------
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.win_loss_summary where dimension = 'stage'), 0, 'a customer owner sees no stage rows');
select throws_ok($$ insert into public.win_loss_records (deal_name, outcome, stage) values ('Forged', 'no_decision', 'proposal') $$,
  '42501', null, 'a customer owner cannot insert a staged record');

select * from finish();
rollback;
