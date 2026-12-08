-- Account segmentation (pgTAP). NOT RUN by the author (no Postgres was available): run with `supabase test db`.
-- Requires 20290315000000_account_segmentation.sql and its dependencies (see the header of that migration).
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- ------------------------------------------------------------------ objects --
select has_view('public', 'segment_accounts_v', 'segment view exists');
select has_function('public', 'staff_segment_counts', array['integer', 'integer', 'boolean'], 'RPC exists');

-- ---------------------------------------------------------- tenant boundary --
select is(has_table_privilege('authenticated', 'public.segment_accounts_v', 'SELECT')
          or has_table_privilege('anon', 'public.segment_accounts_v', 'SELECT'),
          false, 'segment view is not readable by authenticated or anon');
select is(has_function_privilege('anon', 'public.staff_segment_counts(integer, integer, boolean)', 'EXECUTE'),
          false, 'anon cannot run the RPC');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005aa","role":"authenticated"}', true);
select throws_ok($$select public.staff_segment_counts()$$, '42501', 'forbidden', 'non-staff is rejected');
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.staff_segment_counts()$$, '42501', 'forbidden', 'unauthenticated is rejected');

-- ----------------------------------------------------------------- fixtures --
-- s1: business_profile answers + 3 handled calls + 2 active technicians + one pending technician.
-- s2: only signup_qualification answers (fallback), no calls.
-- s3: no answers at all.
-- s4: free-text value outside the option list, claims 'solo' but has 2 active technicians.
-- s5: platform staff (must not be counted as an account).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000005e1', 's1@seg.test'),
  ('00000000-0000-0000-0000-0000000005e2', 's2@seg.test'),
  ('00000000-0000-0000-0000-0000000005e3', 's3@seg.test'),
  ('00000000-0000-0000-0000-0000000005e4', 's4@seg.test'),
  ('00000000-0000-0000-0000-0000000005e5', 's5@seg.test');
insert into public.profiles (id, email)
  select id, email from auth.users where id in (
    '00000000-0000-0000-0000-0000000005e1', '00000000-0000-0000-0000-0000000005e2', '00000000-0000-0000-0000-0000000005e3',
    '00000000-0000-0000-0000-0000000005e4', '00000000-0000-0000-0000-0000000005e5')
  on conflict (id) do nothing;
update public.profiles set is_staff = true where id = '00000000-0000-0000-0000-0000000005e5';

insert into public.business_profile (user_id, primary_industry, team_size, scheduling_tool) values
  ('00000000-0000-0000-0000-0000000005e1', 'hvac',          '6-15', 'jobber'),
  ('00000000-0000-0000-0000-0000000005e4', 'Pool & Spa ',   'solo', 'service_titan');
insert into public.signup_qualification (user_id, status, trade, team_size) values
  ('00000000-0000-0000-0000-0000000005e2', 'completed', 'plumbing', '2-5');

-- Handled calls: 3 inside the 30-day window for s1, 1 outside it, 1 spam (excluded by north_star_calls_v).
insert into public.calls (user_id, call_datetime, vapi_call_id, status) values
  ('00000000-0000-0000-0000-0000000005e1', now() - interval '1 day',   'seg-v1', 'new_lead'),
  ('00000000-0000-0000-0000-0000000005e1', now() - interval '10 days', 'seg-v2', 'new_lead'),
  ('00000000-0000-0000-0000-0000000005e1', now() - interval '29 days', 'seg-v3', 'new_lead'),
  ('00000000-0000-0000-0000-0000000005e1', now() - interval '45 days', 'seg-v4', 'new_lead'),
  ('00000000-0000-0000-0000-0000000005e1', now() - interval '2 days',  'seg-v5', 'spam');

insert into public.team_members (account_owner_id, member_email, role, invite_status) values
  ('00000000-0000-0000-0000-0000000005e1', 't1@seg.test', 'technician', 'active'),
  ('00000000-0000-0000-0000-0000000005e1', 't2@seg.test', 'technician', 'active'),
  ('00000000-0000-0000-0000-0000000005e1', 't3@seg.test', 'technician', 'pending'),
  ('00000000-0000-0000-0000-0000000005e4', 't4@seg.test', 'technician', 'active'),
  ('00000000-0000-0000-0000-0000000005e4', 't5@seg.test', 'technician', 'active');

-- --------------------------------------------------------------------- view --
select is((select trade || '/' || size || '/' || tech_stack from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e1'),
          'hvac/6-15/jobber', 's1: business_profile answers are used');
select is((select calls_30d from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e1'),
          3, 's1: only handled calls inside the 30-day window count (old and spam calls excluded)');
select is((select technicians_n from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e1'),
          2, 's1: pending technician invites are not counted');
select is((select trade || '/' || size || '/' || tech_stack || '/' || trade_source || '/' || size_source
             from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e2'),
          'plumbing/2-5/unknown/signup_qualification/signup_qualification', 's2: signup answers are the fallback; tech stack has no fallback');
select is((select calls_30d from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e2'),
          0, 's2: no calls shows 0, not NULL');
select is((select trade || '/' || size || '/' || tech_stack from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e3'),
          'unknown/unknown/unknown', 's3: no answers is "unknown", never dropped');
select is((select trade from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e4'),
          'unrecognised', 's4: a free-text trade outside the option list is "unrecognised", not "other"');
select is((select count(*) from public.segment_accounts_v where user_id = '00000000-0000-0000-0000-0000000005e5'),
          0::bigint, 's5: platform staff is not an eligible account');

-- ---------------------------------------------------------------- staff RPC --
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000005e5', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000005e5","role":"authenticated"}', true);

select lives_ok($$select public.staff_segment_counts()$$, 'staff can run the RPC');
select is((public.staff_segment_counts(null, null, false) ->> 'accounts_n')::bigint,
          (select count(*) from public.segment_accounts_v), 'RPC account count equals the eligible-account view');
select is((select sum((x ->> 'accounts_n')::bigint) from jsonb_array_elements(public.staff_segment_counts(null, null, false) -> 'segments') x),
          (select count(*) from public.segment_accounts_v), 'segment counts add up to the account count (no account lost or double counted)');
select is((public.staff_segment_counts(null, null, false) -> 'segments' -> 0 ->> 'call_band'), 'unbanded',
          'without cut-offs the call band is "unbanded" (no default cut-off is invented)');
select is((select (x ->> 'accounts_n')::integer
             from jsonb_array_elements(public.staff_segment_counts(2, 10, false) -> 'segments') x
            where x ->> 'trade' = 'hvac' and x ->> 'size' = '6-15' and x ->> 'tech_stack' = 'jobber' and x ->> 'call_band' = 'mid'),
          1, 'with cut-offs 2 and 10, s1 (3 calls) lands in the mid band');
select cmp_ok((public.staff_segment_counts(null, null, false) -> 'data_quality' ->> 'size_below_observed_technicians_n')::integer, '>=', 1,
              's4 (solo, 2 active technicians) is flagged as inconsistent');
select throws_ok($$select public.staff_segment_counts(5, null, true)$$, '22023', 'pass both p_calls_low and p_calls_high, or neither',
                 'one cut-off without the other is rejected');
select throws_ok($$select public.staff_segment_counts(10, 5, true)$$, '22023', 'require 1 <= p_calls_low < p_calls_high <= 1000000',
                 'inverted cut-offs are rejected');
select is(position('00000000-0000-0000-0000-0000000005e1' in public.staff_segment_counts(null, null, false)::text), 0,
          'RPC output contains no account identifiers');

select * from finish();
rollback;
