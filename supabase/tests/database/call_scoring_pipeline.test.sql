-- Call scoring pipeline. Run with:  supabase test db
-- Covers migrations 20290404000000_call_scoring_pipeline.sql and 20290404000100_call_scoring_guard_scores.sql.
--   * claim RPC: eligibility, lock, stuck-job reclaim, retry timing, privileges
--   * stamp trigger: scored_at / score_status / rubric version follow call_score
--   * guard trigger: browser roles cannot write scoring bookkeeping, other columns still editable
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test');
insert into public.profiles (id, email, full_name) values ('00000000-0000-0000-0000-0000000000a1', 'owner@acme.test', 'Jane Doe')
  on conflict (id) do update set full_name = excluded.full_name;

-- c1 eligible | c2 too recent | c3 voicemail | c4 already scored | c5 short transcript | c6 outside lookback | c7 retry in the future | c8 retry due
insert into public.calls (id, user_id, call_datetime, transcript, is_voicemail, call_score, score_status, score_next_attempt_at) values
  ('00000000-0000-0000-0000-00000000c001', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, null, null, null),
  ('00000000-0000-0000-0000-00000000c002', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 minutes', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, null, null, null),
  ('00000000-0000-0000-0000-00000000c003', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'Voicemail: please call me back about my furnace.', true, null, null, null),
  ('00000000-0000-0000-0000-00000000c004', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, 70, null, null),
  ('00000000-0000-0000-0000-00000000c005', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'hi', false, null, null, null),
  ('00000000-0000-0000-0000-00000000c006', '00000000-0000-0000-0000-0000000000a1', now() - interval '20 days', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, null, null, null),
  ('00000000-0000-0000-0000-00000000c007', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, null, 'pending_retry', now() + interval '1 hour'),
  ('00000000-0000-0000-0000-00000000c008', '00000000-0000-0000-0000-0000000000a1', now() - interval '2 hours', 'AGENT: Hello, how can I help? CALLER: My AC is broken.', false, null, 'pending_retry', now() - interval '1 minute');

select has_column('public', 'calls', c, 'calls.' || c || ' exists')
  from unnest(array['score_status','score_attempts','score_next_attempt_at','score_locked_at','score_error','scored_at','score_rubric_version']) as c;

select is(has_function_privilege('authenticated', 'public.claim_calls_for_scoring(integer,integer)', 'execute'), false, 'authenticated cannot claim');
select is(has_function_privilege('anon', 'public.claim_calls_for_scoring(integer,integer)', 'execute'), false, 'anon cannot claim');
select is(has_function_privilege('service_role', 'public.claim_calls_for_scoring(integer,integer)', 'execute'), true, 'service_role can claim');

-- claim: only c1 and c8 (c6 is outside the default 7-day lookback)
create temp table claimed1 as select * from public.claim_calls_for_scoring(20, 7);
select results_eq('select id from claimed1 order by id',
  $$values ('00000000-0000-0000-0000-00000000c001'::uuid), ('00000000-0000-0000-0000-00000000c008'::uuid)$$,
  'claims only eligible calls');
select is((select count(*)::int from public.calls where score_status = 'scoring'), 2, 'claimed rows are marked scoring');
select is((select count(*)::int from public.claim_calls_for_scoring(20, 7)), 0, 'a second claim sees nothing (locked)');
select is((select count(*)::int from public.claim_calls_for_scoring(20, 30) where id = '00000000-0000-0000-0000-00000000c006'), 1, 'wider lookback includes the old call');

-- stuck job reclaim
update public.calls set score_locked_at = now() - interval '20 minutes' where id = '00000000-0000-0000-0000-00000000c001';
select is((select count(*)::int from public.claim_calls_for_scoring(20, 7) where id = '00000000-0000-0000-0000-00000000c001'), 1, 'job stuck in scoring > 15 min is reclaimed');

-- stamp trigger
update public.calls set call_score = 88 where id = '00000000-0000-0000-0000-00000000c001';
select is((select score_status from public.calls where id = '00000000-0000-0000-0000-00000000c001'), 'scored', 'status becomes scored');
select isnt((select scored_at from public.calls where id = '00000000-0000-0000-0000-00000000c001'), null, 'scored_at is stamped');
select is((select score_rubric_version from public.calls where id = '00000000-0000-0000-0000-00000000c001')::int, 1, 'rubric version defaults to 1');
select is((select score_locked_at from public.calls where id = '00000000-0000-0000-0000-00000000c001'), null, 'lock cleared');

-- guard trigger
create or replace function pg_temp.as_role(p_sql text, p_role text, p_sub uuid default null) returns text
language plpgsql as $f$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p_sub::text, ''), true);
  perform set_config('request.jwt.claim.role', p_role, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
    reset role;
    return 'ok';
  exception when others then
    reset role;
    return sqlerrm;
  end;
end $f$;

select is(pg_temp.as_role($$update public.calls set score_status = 'failed' where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'call scoring columns are system-managed', 'authenticated user cannot write score_status');
select is(pg_temp.as_role($$update public.calls set score_attempts = 0 where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'ok', 'writing an unchanged scoring value is not blocked');
select is(pg_temp.as_role($$update public.calls set summary = 'edited' where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'ok', 'other columns stay editable by the owner');

select is(pg_temp.as_role($$update public.calls set call_score = 99 where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'call scoring columns are system-managed', 'authenticated user cannot forge call_score');
select is(pg_temp.as_role($$update public.calls set lead_score = 99 where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'call scoring columns are system-managed', 'authenticated user cannot forge lead_score');
select is(pg_temp.as_role($$insert into public.calls (user_id, call_score) values ('00000000-0000-0000-0000-0000000000a1', 99)$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'call scoring columns are system-managed', 'authenticated user cannot insert a pre-scored call');
select is(pg_temp.as_role($$update public.calls set booking_outcome = 'booked' where id = '00000000-0000-0000-0000-00000000c002'$$, 'authenticated', '00000000-0000-0000-0000-0000000000a1'),
  'ok', 'booking_outcome stays client-writable');

select * from finish();
rollback;
